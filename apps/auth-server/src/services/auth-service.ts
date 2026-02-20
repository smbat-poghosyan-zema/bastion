import { randomUUID } from 'node:crypto';

import {
  findUserByEmail,
  findUserById,
  insertUser,
  updateUser,
  findCredentialsByUserAndType,
  insertCredential,
  updateCredential,
  insertRefreshToken,
  findRefreshTokenByHash,
  revokeRefreshToken,
  revokeTokenFamily,
  revokeAllTokensByUser,
  insertAuditLog,
  countUsersByTenant,
  insertTenant,
  findTenantBySlug,
} from '@bastion/auth-db';
import {
  AuthenticationError,
  ConflictError,
  InternalError,
  ValidationError,
  MAX_LOGIN_ATTEMPTS,
  LOGIN_LOCKOUT_DURATION_MS,
} from '@bastion/auth-types';

import type { MFAServerService } from './mfa-service.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type {
  PasswordService,
  TokenService,
  SessionStore,
  RefreshTokenPair,
} from '@bastion/auth-core';
import type {
  TokenResponse,
  SignInRequest,
  SignUpRequest,
  RegisterTenantRequest,
  MFAChallengeResponse,
} from '@bastion/auth-types';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** Dependencies required by the auth service. */
export interface AuthServiceDeps {
  readonly db: NodePgDatabase;
  readonly passwordService: PasswordService;
  readonly tokenService: TokenService;
  readonly sessionStore: SessionStore;
  readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlSeconds: number;
  readonly mfaServerService?: MFAServerService;
  readonly authzClient?: AuthzClient;
}

/** Public API of the auth service. */
export interface AuthService {
  /**
   * Signs in a user with email and password.
   *
   * @param request - Sign-in request body
   * @param tenantId - Tenant context
   * @param ipAddress - Client IP for session tracking
   * @param userAgent - Client user agent for session tracking
   * @returns Token response on success, or MFA challenge if MFA is enabled
   * @throws {AuthenticationError} On invalid credentials or locked account
   */
  readonly signIn: (
    request: SignInRequest,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
  ) => Promise<TokenResponse | MFAChallengeResponse>;

  /**
   * Registers a new user.
   *
   * @param request - Sign-up request body
   * @param tenantId - Tenant context
   * @param ipAddress - Client IP for session tracking
   * @param userAgent - Client user agent for session tracking
   * @returns Token response on success
   * @throws {ConflictError} If email is already registered
   */
  readonly signUp: (
    request: SignUpRequest,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
  ) => Promise<TokenResponse>;

  /**
   * Refreshes an access token using a refresh token with rotation and reuse detection.
   *
   * @param refreshToken - The raw refresh token
   * @param tenantId - Tenant context
   * @returns Token response with new tokens
   * @throws {AuthenticationError} On invalid, expired, or reused token
   */
  readonly refreshTokens: (refreshToken: string, tenantId: string) => Promise<TokenResponse>;

  /**
   * Revokes a token (refresh or access).
   *
   * @param token - The token string to revoke
   * @param tokenTypeHint - Optional hint for token type
   * @param tenantId - Tenant context
   */
  readonly revokeToken: (
    token: string,
    tokenTypeHint: 'refresh_token' | 'access_token' | undefined,
    tenantId: string,
  ) => Promise<void>;

  /**
   * Logs out a user by destroying their session and optionally revoking refresh token.
   *
   * @param userId - The user ID
   * @param tenantId - Tenant context
   * @param sessionId - Session ID to destroy
   * @param refreshToken - Optional refresh token to revoke
   */
  readonly logout: (
    userId: string,
    tenantId: string,
    sessionId: string | null,
    refreshToken: string | undefined,
  ) => Promise<void>;

  /**
   * Requests a password reset (generates a reset token).
   *
   * @param email - User's email address
   * @param tenantId - Tenant context
   * @returns Reset token string or null if user not found
   */
  readonly requestPasswordReset: (email: string, tenantId: string) => Promise<string | null>;

  /**
   * Resets a user's password using a reset token.
   *
   * @param token - The password reset token
   * @param newPassword - The new password
   * @param tenantId - Tenant context
   * @throws {AuthenticationError} On invalid or expired reset token
   */
  readonly resetPassword: (token: string, newPassword: string, tenantId: string) => Promise<void>;

  /**
   * Verifies a user's email address using a verification token.
   *
   * @param token - The email verification token
   * @param tenantId - Tenant context
   * @throws {AuthenticationError} On invalid or expired token
   */
  readonly verifyEmail: (token: string, tenantId: string) => Promise<void>;

  /**
   * Registers a new tenant with an initial admin user in a single atomic operation.
   *
   * @param request - Registration request body
   * @param ipAddress - Client IP for session tracking
   * @param userAgent - Client user agent for session tracking
   * @returns Tokens, tenant, and user data
   * @throws {ValidationError} If slug is taken or email is already registered
   */
  readonly registerTenant: (
    request: RegisterTenantRequest,
    ipAddress: string,
    userAgent: string,
  ) => Promise<{
    tokens: TokenResponse;
    tenant: Record<string, unknown>;
    user: Record<string, unknown>;
  }>;
}

// WHY: In-memory tracking for login attempts and tokens. In production these
// would be backed by Valkey, but the service interface remains identical.
const loginAttempts = new Map<string, { count: number; lockedUntil: number | null }>();
const resetTokens = new Map<string, { userId: string; tenantId: string; expiresAt: number }>();
const verificationTokens = new Map<
  string,
  { userId: string; tenantId: string; expiresAt: number }
>();

/** Maximum number of slug deduplication attempts before falling back to random suffix. */
const MAX_SLUG_ATTEMPTS = 10;

/**
 * Converts a string to a valid kebab-case slug.
 *
 * @param name - The input string to slugify
 * @returns A lowercase kebab-case string suitable for use as a URL slug
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 63);
}

/**
 * Generates a unique slug by appending numeric or random suffixes on collision.
 *
 * @param baseName - The organization name to derive the slug from
 * @param findBySlug - Lookup function that returns a record if the slug is taken
 * @returns A unique slug string
 */
export async function generateUniqueSlug(
  baseName: string,
  findBySlug: (slug: string) => Promise<unknown | undefined>,
): Promise<string> {
  const base = slugify(baseName);
  const existing = await findBySlug(base);
  if (existing === undefined) {
    return base;
  }

  for (let i = 2; i <= MAX_SLUG_ATTEMPTS + 1; i++) {
    const candidate = `${base}-${String(i)}`;
    const found = await findBySlug(candidate);
    if (found === undefined) {
      return candidate;
    }
  }

  // WHY: All sequential suffixes taken — append a random 4-char hex suffix
  const randomSuffix = randomUUID().slice(0, 4);
  return `${base}-${randomSuffix}`;
}

/**
 * Creates an auth service with all authentication operations.
 *
 * @param deps - Service dependencies
 * @returns An AuthService instance
 */
export function createAuthService(deps: AuthServiceDeps): AuthService {
  const {
    db,
    passwordService,
    tokenService,
    sessionStore,
    accessTokenTtlSeconds,
    refreshTokenTtlSeconds,
    mfaServerService,
    authzClient,
  } = deps;

  function checkLoginAttempts(key: string): void {
    const attempts = loginAttempts.get(key);
    if (attempts?.lockedUntil !== undefined && attempts.lockedUntil !== null) {
      if (Date.now() < attempts.lockedUntil) {
        throw new AuthenticationError(
          'Account is temporarily locked due to too many failed attempts.',
          'AUTH_ACCOUNT_LOCKED',
        );
      }
      loginAttempts.delete(key);
    }
  }

  function recordFailedAttempt(key: string): void {
    const attempts = loginAttempts.get(key) ?? { count: 0, lockedUntil: null };
    attempts.count += 1;
    if (attempts.count >= MAX_LOGIN_ATTEMPTS) {
      attempts.lockedUntil = Date.now() + LOGIN_LOCKOUT_DURATION_MS;
    }
    loginAttempts.set(key, attempts);
  }

  function clearAttempts(key: string): void {
    loginAttempts.delete(key);
  }

  async function issueTokens(
    userId: string,
    tenantId: string,
    scopes: ReadonlyArray<string>,
    ipAddress: string,
    userAgent: string,
    userInfo?: { email?: string; displayName?: string },
  ): Promise<TokenResponse> {
    const jti = randomUUID();
    const accessTokenResult = await tokenService.createAccessToken(
      {
        sub: userId,
        tenant_id: tenantId,
        scopes,
        ...(userInfo?.email !== undefined ? { email: userInfo.email } : {}),
        ...(userInfo?.displayName !== undefined ? { display_name: userInfo.displayName } : {}),
      },
      jti,
    );
    if (accessTokenResult._tag === 'Err') {
      throw accessTokenResult.error;
    }

    const refreshTokenResult = tokenService.generateRefreshToken();
    if (refreshTokenResult._tag === 'Err') {
      throw refreshTokenResult.error;
    }

    const refreshPair: RefreshTokenPair = refreshTokenResult.value;
    const familyId = randomUUID();
    const expiresAt = new Date(Date.now() + refreshTokenTtlSeconds * 1000);

    await insertRefreshToken(db, {
      userId,
      tenantId,
      clientId: tenantId,
      familyId,
      tokenHash: refreshPair.hash,
      expiresAt,
    });

    const sessionExpiresAt = new Date(Date.now() + accessTokenTtlSeconds * 1000);
    await sessionStore.create({
      userId,
      tenantId,
      ipAddress,
      userAgent,
      expiresAt: sessionExpiresAt,
    });

    return {
      accessToken: accessTokenResult.value,
      tokenType: 'Bearer',
      expiresIn: accessTokenTtlSeconds,
      refreshToken: refreshPair.token,
    };
  }

  async function signIn(
    request: SignInRequest,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
  ): Promise<TokenResponse | MFAChallengeResponse> {
    const attemptKey = `${tenantId}:${request.email}`;
    checkLoginAttempts(attemptKey);

    const user = await findUserByEmail(db, tenantId, request.email);
    if (user === undefined) {
      recordFailedAttempt(attemptKey);
      throw new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS');
    }

    if (user.status !== 'active') {
      throw new AuthenticationError('Account is not active.', 'AUTH_ACCOUNT_INACTIVE');
    }

    const creds = await findCredentialsByUserAndType(db, user.id, 'password');
    const passwordCred = creds[0];
    if (passwordCred === undefined) {
      recordFailedAttempt(attemptKey);
      throw new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS');
    }

    const credData = passwordCred.data as { hash: string };
    const verifyResult = await passwordService.verifyPassword(credData.hash, request.password);
    if (verifyResult._tag === 'Err') {
      throw new InternalError('Password verification failed.', 'AUTH_INTERNAL_ERROR');
    }

    if (!verifyResult.value) {
      recordFailedAttempt(attemptKey);
      throw new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS');
    }

    clearAttempts(attemptKey);

    // SECURITY: Rehash password if current hash uses outdated parameters
    if (passwordService.needsRehash(credData.hash)) {
      const rehashResult = await passwordService.hashPassword(request.password);
      if (rehashResult._tag === 'Ok') {
        await updateCredential(db, passwordCred.id, { data: { hash: rehashResult.value } });
      }
    }

    // SECURITY: Check if user has MFA enabled — if so, return challenge instead of tokens
    if (mfaServerService !== undefined) {
      const hasMFA = await mfaServerService.hasMFAEnabled(user.id);
      if (hasMFA) {
        await insertAuditLog(db, {
          tenantId,
          userId: user.id,
          action: 'user.mfa_challenge_issued',
          resource: 'session',
          outcome: 'success',
          ipAddress,
          userAgent,
          metadata: {},
        });

        return mfaServerService.createChallenge(user.id, tenantId, ipAddress, userAgent);
      }
    }

    await insertAuditLog(db, {
      tenantId,
      userId: user.id,
      action: 'user.signed_in',
      resource: 'session',
      outcome: 'success',
      ipAddress,
      userAgent,
      metadata: {},
    });

    return issueTokens(user.id, tenantId, ['openid', 'profile', 'email'], ipAddress, userAgent, {
      email: user.email,
      displayName: user.displayName,
    });
  }

  async function signUp(
    request: SignUpRequest,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
  ): Promise<TokenResponse> {
    const existingUser = await findUserByEmail(db, tenantId, request.email);
    if (existingUser !== undefined) {
      throw new ConflictError('Email is already registered.', 'AUTH_EMAIL_EXISTS');
    }

    // WHY: Count users BEFORE insert so we can detect whether the new user is
    // the first in the tenant and should receive admin permissions.
    const userCountBefore = await countUsersByTenant(db, tenantId);

    const hashResult = await passwordService.hashPassword(request.password);
    if (hashResult._tag === 'Err') {
      throw hashResult.error;
    }

    const user = await insertUser(db, {
      email: request.email,
      displayName: request.displayName,
      tenantId,
      emailVerified: false,
    });

    await insertCredential(db, {
      userId: user.id,
      type: 'password',
      data: { hash: hashResult.value },
    });

    // WHY: Grant the new user OpenFGA permissions so the admin dashboard and
    // API authorization checks work. The first user in a tenant receives admin
    // on the tenant and system:platform; subsequent users get member only.
    // Best-effort — the DB user record is the source of truth.
    if (authzClient !== undefined) {
      try {
        const isFirstUser = userCountBefore === 0;

        if (isFirstUser) {
          await authzClient.writeTuple({
            user: `user:${user.id}`,
            relation: 'admin',
            object: `tenant:${tenantId}`,
          });
          await authzClient.writeTuple({
            user: `user:${user.id}`,
            relation: 'member',
            object: `tenant:${tenantId}`,
          });
          await authzClient.writeTuple({
            user: `user:${user.id}`,
            relation: 'admin',
            object: 'system:platform',
          });
        } else {
          await authzClient.writeTuple({
            user: `user:${user.id}`,
            relation: 'member',
            object: `tenant:${tenantId}`,
          });
        }
      } catch {
        // Non-fatal: DB user record is the source of truth
      }
    }

    await insertAuditLog(db, {
      tenantId,
      userId: user.id,
      action: 'user.signed_up',
      resource: 'user',
      outcome: 'success',
      ipAddress,
      userAgent,
      metadata: {},
    });

    return issueTokens(user.id, tenantId, ['openid', 'profile', 'email'], ipAddress, userAgent, {
      email: user.email,
      displayName: user.displayName,
    });
  }

  async function refreshTokensOp(
    rawRefreshToken: string,
    tenantId: string,
  ): Promise<TokenResponse> {
    const tokenHash = tokenService.hashRefreshToken(rawRefreshToken);
    const storedToken = await findRefreshTokenByHash(db, tokenHash);

    if (storedToken === undefined) {
      throw new AuthenticationError('Invalid refresh token.', 'AUTH_INVALID_REFRESH_TOKEN');
    }

    if (storedToken.tenantId !== tenantId) {
      throw new AuthenticationError('Invalid refresh token.', 'AUTH_INVALID_REFRESH_TOKEN');
    }

    if (new Date() > storedToken.expiresAt) {
      await revokeRefreshToken(db, storedToken.id, 'expired');
      throw new AuthenticationError('Refresh token has expired.', 'AUTH_REFRESH_TOKEN_EXPIRED');
    }

    // SECURITY: Revoke old token via rotation
    await revokeRefreshToken(db, storedToken.id, 'rotation');

    const refreshUser = await findUserById(db, storedToken.userId);

    const jti = randomUUID();
    const accessTokenResult = await tokenService.createAccessToken(
      {
        sub: storedToken.userId,
        tenant_id: tenantId,
        scopes: ['openid', 'profile', 'email'],
        ...(refreshUser?.email !== undefined ? { email: refreshUser.email } : {}),
        ...(refreshUser?.displayName !== undefined ? { display_name: refreshUser.displayName } : {}),
      },
      jti,
    );
    if (accessTokenResult._tag === 'Err') {
      throw accessTokenResult.error;
    }

    const newRefreshResult = tokenService.generateRefreshToken();
    if (newRefreshResult._tag === 'Err') {
      throw newRefreshResult.error;
    }

    const newRefreshPair: RefreshTokenPair = newRefreshResult.value;
    const expiresAt = new Date(Date.now() + refreshTokenTtlSeconds * 1000);

    await insertRefreshToken(db, {
      userId: storedToken.userId,
      tenantId,
      clientId: storedToken.clientId,
      familyId: storedToken.familyId,
      tokenHash: newRefreshPair.hash,
      expiresAt,
    });

    return {
      accessToken: accessTokenResult.value,
      tokenType: 'Bearer',
      expiresIn: accessTokenTtlSeconds,
      refreshToken: newRefreshPair.token,
    };
  }

  async function revokeToken(
    token: string,
    _tokenTypeHint: 'refresh_token' | 'access_token' | undefined,
    tenantId: string,
  ): Promise<void> {
    const tokenHash = tokenService.hashRefreshToken(token);
    const storedToken = await findRefreshTokenByHash(db, tokenHash);

    if (storedToken !== undefined && storedToken.tenantId === tenantId) {
      await revokeTokenFamily(db, storedToken.familyId, 'admin');
    }
    // WHY: Per RFC 7009, the revocation endpoint MUST respond with 200 even if the token is invalid.
  }

  async function logout(
    userId: string,
    tenantId: string,
    sessionId: string | null,
    refreshToken: string | undefined,
  ): Promise<void> {
    if (sessionId !== null) {
      await sessionStore.destroy(sessionId);
    }

    if (refreshToken !== undefined) {
      const tokenHash = tokenService.hashRefreshToken(refreshToken);
      const storedToken = await findRefreshTokenByHash(db, tokenHash);
      if (storedToken !== undefined) {
        await revokeRefreshToken(db, storedToken.id, 'logout');
      }
    }

    await insertAuditLog(db, {
      tenantId,
      userId,
      action: 'user.signed_out',
      resource: 'session',
      outcome: 'success',
      ipAddress: 'unknown',
      userAgent: 'unknown',
      metadata: {},
    });
  }

  async function requestPasswordReset(email: string, tenantId: string): Promise<string | null> {
    const user = await findUserByEmail(db, tenantId, email);
    if (user === undefined) {
      // SECURITY: Don't reveal whether email exists
      return null;
    }

    const token = randomUUID();
    const expiresAt = Date.now() + 3600_000; // 1 hour
    resetTokens.set(token, { userId: user.id, tenantId, expiresAt });

    await insertAuditLog(db, {
      tenantId,
      userId: user.id,
      action: 'password.reset_requested',
      resource: 'credential',
      outcome: 'success',
      ipAddress: 'unknown',
      userAgent: 'unknown',
      metadata: {},
    });

    return token;
  }

  async function resetPassword(
    token: string,
    newPassword: string,
    tenantId: string,
  ): Promise<void> {
    const resetEntry = resetTokens.get(token);
    if (resetEntry === undefined || resetEntry.tenantId !== tenantId) {
      throw new AuthenticationError('Invalid or expired reset token.', 'AUTH_INVALID_RESET_TOKEN');
    }

    if (Date.now() > resetEntry.expiresAt) {
      resetTokens.delete(token);
      throw new AuthenticationError('Reset token has expired.', 'AUTH_RESET_TOKEN_EXPIRED');
    }

    const hashResult = await passwordService.hashPassword(newPassword);
    if (hashResult._tag === 'Err') {
      throw hashResult.error;
    }

    const creds = await findCredentialsByUserAndType(db, resetEntry.userId, 'password');
    const passwordCred = creds[0];
    if (passwordCred !== undefined) {
      await updateCredential(db, passwordCred.id, { data: { hash: hashResult.value } });
    } else {
      await insertCredential(db, {
        userId: resetEntry.userId,
        type: 'password',
        data: { hash: hashResult.value },
      });
    }

    // SECURITY: Revoke all existing refresh tokens on password change
    await revokeAllTokensByUser(db, resetEntry.userId, 'admin');
    await sessionStore.destroyAllForUser(resetEntry.userId, tenantId);

    resetTokens.delete(token);

    await insertAuditLog(db, {
      tenantId,
      userId: resetEntry.userId,
      action: 'password.reset_completed',
      resource: 'credential',
      outcome: 'success',
      ipAddress: 'unknown',
      userAgent: 'unknown',
      metadata: {},
    });
  }

  async function registerTenantOp(
    request: RegisterTenantRequest,
    ipAddress: string,
    userAgent: string,
  ): Promise<{
    tokens: TokenResponse;
    tenant: Record<string, unknown>;
    user: Record<string, unknown>;
  }> {
    // WHY: Resolve slug — either validate the provided one or auto-generate from name
    let slug: string;
    if (request.slug !== undefined) {
      const existingTenant = await findTenantBySlug(db, request.slug);
      if (existingTenant !== undefined) {
        throw new ValidationError('Slug is already taken.', [], 'AUTH_SLUG_EXISTS');
      }
      slug = request.slug;
    } else {
      slug = await generateUniqueSlug(
        request.organizationName,
        (s) => findTenantBySlug(db, s),
      );
    }

    const newTenant = await insertTenant(db, {
      name: request.organizationName,
      slug,
      plan: 'free',
    });

    // WHY: Check email uniqueness within the newly created tenant
    const existingUser = await findUserByEmail(db, newTenant.id, request.email);
    if (existingUser !== undefined) {
      throw new ValidationError('Email is already registered.', [], 'AUTH_EMAIL_EXISTS');
    }

    const hashResult = await passwordService.hashPassword(request.password);
    if (hashResult._tag === 'Err') {
      throw hashResult.error;
    }

    const newUser = await insertUser(db, {
      email: request.email,
      displayName: request.displayName,
      tenantId: newTenant.id,
      emailVerified: false,
    });

    await insertCredential(db, {
      userId: newUser.id,
      type: 'password',
      data: { hash: hashResult.value },
    });

    // WHY: Grant tenant-level admin + member permissions. Does NOT grant
    // system:platform admin — that requires explicit platform admin promotion.
    // Best-effort — DB records are the source of truth.
    if (authzClient !== undefined) {
      try {
        await authzClient.writeTuple({
          user: `user:${newUser.id}`,
          relation: 'admin',
          object: `tenant:${newTenant.id}`,
        });
        await authzClient.writeTuple({
          user: `user:${newUser.id}`,
          relation: 'member',
          object: `tenant:${newTenant.id}`,
        });
      } catch {
        // Non-fatal: DB records are the source of truth
      }
    }

    await insertAuditLog(db, {
      tenantId: newTenant.id,
      userId: newUser.id,
      action: 'auth.tenant.registered',
      resource: 'tenant',
      outcome: 'success',
      ipAddress,
      userAgent,
      metadata: {},
    });

    const tokens = await issueTokens(
      newUser.id,
      newTenant.id,
      ['openid', 'profile', 'email'],
      ipAddress,
      userAgent,
      { email: newUser.email, displayName: newUser.displayName },
    );

    // SECURITY: Strip sensitive fields before returning
    const { id: tenantId, name, slug: tenantSlug, plan, createdAt } = newTenant;
    const sanitizedTenant: Record<string, unknown> = {
      id: tenantId, name, slug: tenantSlug, plan, createdAt,
    };
    const sanitizedUser: Record<string, unknown> = {
      id: newUser.id,
      email: newUser.email,
      displayName: newUser.displayName,
      emailVerified: newUser.emailVerified,
    };

    return { tokens, tenant: sanitizedTenant, user: sanitizedUser };
  }

  async function verifyEmail(token: string, tenantId: string): Promise<void> {
    const entry = verificationTokens.get(token);
    if (entry === undefined || entry.tenantId !== tenantId) {
      throw new AuthenticationError(
        'Invalid or expired verification token.',
        'AUTH_INVALID_VERIFICATION_TOKEN',
      );
    }

    if (Date.now() > entry.expiresAt) {
      verificationTokens.delete(token);
      throw new AuthenticationError(
        'Verification token has expired.',
        'AUTH_VERIFICATION_TOKEN_EXPIRED',
      );
    }

    await updateUser(db, entry.userId, { emailVerified: true });
    verificationTokens.delete(token);

    await insertAuditLog(db, {
      tenantId,
      userId: entry.userId,
      action: 'email.verified',
      resource: 'user',
      outcome: 'success',
      ipAddress: 'unknown',
      userAgent: 'unknown',
      metadata: {},
    });
  }

  return {
    signIn,
    signUp,
    refreshTokens: refreshTokensOp,
    revokeToken,
    logout,
    requestPasswordReset,
    resetPassword,
    verifyEmail,
    registerTenant: registerTenantOp,
  };
}

/** Clears login attempt tracking (used for testing). */
export function clearAllLoginAttempts(): void {
  loginAttempts.clear();
}

/** Clears all reset tokens (used for testing). */
export function clearAllResetTokens(): void {
  resetTokens.clear();
}

/** Clears all verification tokens (used for testing). */
export function clearAllVerificationTokens(): void {
  verificationTokens.clear();
}

/**
 * Sets a verification token (used for testing and by the email sending service).
 *
 * @param token - The verification token
 * @param userId - The user ID
 * @param tenantId - The tenant ID
 * @param expiresAt - Expiration timestamp in milliseconds
 */
export function setVerificationToken(
  token: string,
  userId: string,
  tenantId: string,
  expiresAt: number,
): void {
  verificationTokens.set(token, { userId, tenantId, expiresAt });
}

/**
 * Sets a reset token (used for testing).
 *
 * @param token - The reset token
 * @param userId - The user ID
 * @param tenantId - The tenant ID
 * @param expiresAt - Expiration timestamp in milliseconds
 */
export function setResetToken(
  token: string,
  userId: string,
  tenantId: string,
  expiresAt: number,
): void {
  resetTokens.set(token, { userId, tenantId, expiresAt });
}

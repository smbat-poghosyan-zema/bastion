import { randomUUID } from 'node:crypto';

import {
  findFederatedIdentityByProviderSubject,
  findFederatedIdentitiesByUser,
  insertFederatedIdentity,
  deleteFederatedIdentity,
  findUserByEmail,
  findUserById,
  insertUser,
  insertAuditLog,
  countUsersByTenant,
  findCredentialsByUserAndType,
} from '@bastion/auth-db';
import {
  AuthenticationError,
  ValidationError,
  SOCIAL_AUTH_TICKET_TTL_SECONDS,
} from '@bastion/auth-types';

import type { AppConfig } from '../config/index.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type {
  OIDCClient,
  OAuthStateManager,
  OAuthStateData,
  OIDCUserInfo,
  TokenService,
  SessionStore,
  RefreshTokenPair,
} from '@bastion/auth-core';
import type {
  SocialAuthorizeRequest,
  TokenResponse,
  LinkedSocialAccount,
} from '@bastion/auth-types';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis } from 'ioredis';

/** Dependencies required by the social auth service. */
export interface SocialAuthServiceDeps {
  readonly db: NodePgDatabase;
  readonly oidcClient: OIDCClient;
  readonly stateManager: OAuthStateManager;
  readonly tokenService: TokenService;
  readonly sessionStore: SessionStore;
  readonly valkey: Redis;
  readonly config: AppConfig;
  readonly authzClient?: AuthzClient;
}

/** Public API of the social auth service. */
export interface SocialAuthService {
  /**
   * Initiates a social authorization flow by generating PKCE + state
   * and returning the OAuth provider authorization URL.
   *
   * @param request - Social authorize request body.
   * @param tenantId - Tenant context.
   * @param ipAddress - Client IP for session tracking.
   * @param userAgent - Client user agent for session tracking.
   * @returns The authorization redirect URL.
   * @throws {InternalError} If state creation or URL building fails.
   */
  readonly initiateAuthorize: (
    request: SocialAuthorizeRequest,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
  ) => Promise<string>;

  /**
   * Handles the OAuth callback from the identity provider: consumes state, exchanges code,
   * finds/creates/links user, issues a ticket, returns the UI redirect URL.
   *
   * @param code - The authorization code from the callback.
   * @param state - The OAuth state from the callback.
   * @param callbackUrl - The full callback URL with query parameters.
   * @returns The UI redirect URL with ticket parameter.
   * @throws {AuthenticationError} If state is invalid or consumed.
   * @throws {InternalError} If code exchange fails.
   */
  readonly handleCallback: (
    code: string,
    state: string,
    callbackUrl: string,
  ) => Promise<string>;

  /**
   * Exchanges a social auth ticket for Bastion tokens.
   *
   * @param ticket - The one-time ticket from the callback redirect.
   * @returns Token response (same shape as sign-in).
   * @throws {AuthenticationError} If ticket is invalid or expired.
   */
  readonly exchangeTicket: (ticket: string) => Promise<TokenResponse>;

  /**
   * Lists all linked social accounts for a user.
   *
   * @param userId - The user ID.
   * @returns Array of linked social accounts.
   */
  readonly listLinkedAccounts: (userId: string) => Promise<ReadonlyArray<LinkedSocialAccount>>;

  /**
   * Unlinks a social account from a user.
   *
   * @param userId - The user ID.
   * @param federatedIdentityId - The federated identity ID to unlink.
   * @throws {ValidationError} If unlinking would leave the user with no auth method.
   * @throws {AuthenticationError} If the federated identity doesn't belong to the user.
   */
  readonly unlinkAccount: (userId: string, federatedIdentityId: string) => Promise<void>;
}

/** Valkey key prefix for social auth tickets. */
const TICKET_KEY_PREFIX = 'bastion:social-ticket:';

/**
 * Creates a social auth service with all social sign-in operations.
 *
 * @param deps - Service dependencies.
 * @returns A SocialAuthService instance.
 */
export function createSocialAuthService(deps: SocialAuthServiceDeps): SocialAuthService {
  const {
    db,
    oidcClient,
    stateManager,
    tokenService,
    sessionStore,
    valkey,
    config,
    authzClient,
  } = deps;

  async function initiateAuthorize(
    request: SocialAuthorizeRequest,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
  ): Promise<string> {
    const { generatePKCECodeVerifier, generateOAuthNonce } =
      await import('@bastion/auth-core');

    const codeVerifier = generatePKCECodeVerifier();
    const nonce = generateOAuthNonce();

    const stateData: OAuthStateData = {
      codeVerifier,
      nonce,
      tenantId,
      provider: request.provider,
      ipAddress,
      userAgent,
      ...(request.redirectUri !== undefined ? { redirectUri: request.redirectUri } : {}),
    };

    const stateResult = await stateManager.create(stateData);
    if (stateResult._tag === 'Err') {
      throw stateResult.error;
    }

    const urlResult = await oidcClient.buildAuthorizationUrl({
      codeVerifier,
      state: stateResult.value,
      nonce,
      scopes: ['profile', 'email'],
    });

    if (urlResult._tag === 'Err') {
      throw urlResult.error;
    }

    return urlResult.value;
  }

  async function handleCallback(
    code: string,
    state: string,
    callbackUrl: string,
  ): Promise<string> {
    // SECURITY: Consume state (single-use) to prevent replay attacks
    const stateResult = await stateManager.consume(state);
    if (stateResult._tag === 'Err') {
      throw stateResult.error;
    }

    const stateData = stateResult.value;
    if (stateData === null) {
      throw new AuthenticationError(
        'Invalid or expired OAuth state.',
        'AUTH_INVALID_OAUTH_STATE',
      );
    }

    // Exchange the authorization code for tokens via OIDC client
    const exchangeResult = await oidcClient.exchangeCode(
      callbackUrl,
      stateData.codeVerifier,
      state,
      stateData.nonce,
    );

    if (exchangeResult._tag === 'Err') {
      throw exchangeResult.error;
    }

    const { userInfo } = exchangeResult.value;

    // Find or create user and link the federated identity
    const tokenData = await findOrCreateUser(
      userInfo,
      stateData.tenantId,
      stateData.provider,
      stateData.ipAddress,
      stateData.userAgent,
    );

    // WHY: Store token data in a short-lived ticket in Valkey. The UI
    // receives only the ticket and exchanges it for actual tokens via a
    // separate POST, avoiding tokens in URL query parameters.
    const ticket = randomUUID();
    const ticketKey = `${TICKET_KEY_PREFIX}${ticket}`;
    await valkey.set(
      ticketKey,
      JSON.stringify(tokenData),
      'EX',
      SOCIAL_AUTH_TICKET_TTL_SECONDS,
    );

    const uiRedirectUrl = stateData.redirectUri ?? config.socialAuth.uiRedirectUrl;
    const separator = uiRedirectUrl.includes('?') ? '&' : '?';
    return `${uiRedirectUrl}${separator}ticket=${encodeURIComponent(ticket)}`;
  }

  async function exchangeTicket(ticket: string): Promise<TokenResponse> {
    const ticketKey = `${TICKET_KEY_PREFIX}${ticket}`;

    // WHY: GETDEL is atomic — retrieves and deletes in one operation,
    // preventing ticket reuse.
    const raw = await valkey.getdel(ticketKey);

    if (raw === null) {
      throw new AuthenticationError(
        'Invalid or expired social auth ticket.',
        'AUTH_INVALID_SOCIAL_TICKET',
      );
    }

    return JSON.parse(raw) as TokenResponse;
  }

  async function listLinkedAccounts(
    userId: string,
  ): Promise<ReadonlyArray<LinkedSocialAccount>> {
    const identities = await findFederatedIdentitiesByUser(db, userId);

    return identities.map((identity) => ({
      id: identity.id,
      provider: identity.provider,
      providerEmail: identity.providerEmail,
      createdAt: identity.createdAt,
      lastUsedAt: identity.lastUsedAt,
    }));
  }

  async function unlinkAccount(
    userId: string,
    federatedIdentityId: string,
  ): Promise<void> {
    const identities = await findFederatedIdentitiesByUser(db, userId);
    const target = identities.find((i) => i.id === federatedIdentityId);

    if (target === undefined) {
      throw new AuthenticationError(
        'Federated identity not found.',
        'AUTH_FEDERATED_IDENTITY_NOT_FOUND',
      );
    }

    if (target.userId !== userId) {
      throw new AuthenticationError(
        'Federated identity does not belong to this user.',
        'AUTH_FEDERATED_IDENTITY_MISMATCH',
      );
    }

    // SECURITY: Prevent unlinking if it would leave the user with no auth method
    const passwordCreds = await findCredentialsByUserAndType(db, userId, 'password');
    const hasPassword = passwordCreds.length > 0;
    const otherIdentities = identities.filter((i) => i.id !== federatedIdentityId);

    if (!hasPassword && otherIdentities.length === 0) {
      throw new ValidationError(
        'Cannot unlink the only authentication method.',
        [],
        'AUTH_CANNOT_UNLINK_ONLY_METHOD',
      );
    }

    await deleteFederatedIdentity(db, federatedIdentityId);

    const user = await findUserById(db, userId);
    if (user !== undefined) {
      await insertAuditLog(db, {
        tenantId: user.tenantId,
        userId,
        action: 'user.social_account_unlinked',
        resource: 'federated_identity',
        outcome: 'success',
        ipAddress: 'unknown',
        userAgent: 'unknown',
        metadata: { provider: target.provider, federatedIdentityId },
      });
    }
  }

  /**
   * Core account linking logic: finds an existing user by provider subject
   * or email, or creates a new user. Issues Bastion tokens.
   */
  async function findOrCreateUser(
    userInfo: OIDCUserInfo,
    tenantId: string,
    provider: string,
    ipAddress: string,
    userAgent: string,
  ): Promise<TokenResponse> {
    // 1. Check if this provider + subject is already linked
    const existingIdentity = await findFederatedIdentityByProviderSubject(
      db,
      tenantId,
      provider,
      userInfo.sub,
    );

    if (existingIdentity !== undefined) {
      // Existing linked account — update lastUsedAt and issue tokens
      const { updateFederatedIdentity } = await import('@bastion/auth-db');
      await updateFederatedIdentity(db, existingIdentity.id, {
        lastUsedAt: new Date(),
        metadata: userInfo.rawProfile,
      });

      await insertAuditLog(db, {
        tenantId,
        userId: existingIdentity.userId,
        action: 'user.social_signed_in',
        resource: 'session',
        outcome: 'success',
        ipAddress,
        userAgent,
        metadata: { provider },
      });

      return issueTokens(existingIdentity.userId, tenantId, ipAddress, userAgent);
    }

    // 2. Auto-link by verified email if the provider email matches an existing user
    if (userInfo.email !== undefined && userInfo.emailVerified) {
      const existingUser = await findUserByEmail(db, tenantId, userInfo.email);

      if (existingUser !== undefined) {
        // Link the social provider to the existing user
        await insertFederatedIdentity(db, {
          userId: existingUser.id,
          tenantId,
          provider: provider as 'google',
          providerSubjectId: userInfo.sub,
          providerEmail: userInfo.email,
          metadata: userInfo.rawProfile,
        });

        await insertAuditLog(db, {
          tenantId,
          userId: existingUser.id,
          action: 'user.social_account_linked',
          resource: 'federated_identity',
          outcome: 'success',
          ipAddress,
          userAgent,
          metadata: { provider, email: userInfo.email },
        });

        return issueTokens(existingUser.id, tenantId, ipAddress, userAgent);
      }
    }

    // 3. Create a new user + federated identity
    const userCountBefore = await countUsersByTenant(db, tenantId);

    const newUser = await insertUser(db, {
      email: userInfo.email ?? `${userInfo.sub}@social.bastion.local`,
      displayName: userInfo.name ?? userInfo.email ?? 'Social User',
      tenantId,
      // WHY: Email is considered verified if the provider says so
      emailVerified: userInfo.emailVerified,
    });

    await insertFederatedIdentity(db, {
      userId: newUser.id,
      tenantId,
      provider: provider as 'google',
      providerSubjectId: userInfo.sub,
      providerEmail: userInfo.email ?? null,
      metadata: userInfo.rawProfile,
    });

    // WHY: Grant OpenFGA permissions — same logic as regular sign-up.
    // First user in tenant gets admin; subsequent users get member only.
    if (authzClient !== undefined) {
      try {
        const isFirstUser = userCountBefore === 0;

        if (isFirstUser) {
          await authzClient.writeTuple({
            user: `user:${newUser.id}`,
            relation: 'admin',
            object: `tenant:${tenantId}`,
          });
          await authzClient.writeTuple({
            user: `user:${newUser.id}`,
            relation: 'member',
            object: `tenant:${tenantId}`,
          });
          await authzClient.writeTuple({
            user: `user:${newUser.id}`,
            relation: 'admin',
            object: 'system:platform',
          });
        } else {
          await authzClient.writeTuple({
            user: `user:${newUser.id}`,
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
      userId: newUser.id,
      action: 'user.social_signed_up',
      resource: 'user',
      outcome: 'success',
      ipAddress,
      userAgent,
      metadata: { provider },
    });

    return issueTokens(newUser.id, tenantId, ipAddress, userAgent);
  }

  /**
   * Issues Bastion access + refresh tokens for a user.
   */
  async function issueTokens(
    userId: string,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
  ): Promise<TokenResponse> {
    const user = await findUserById(db, userId);

    const jti = randomUUID();
    const accessTokenResult = await tokenService.createAccessToken(
      {
        sub: userId,
        tenant_id: tenantId,
        scopes: ['openid', 'profile', 'email'],
        ...(user?.email !== undefined ? { email: user.email } : {}),
        ...(user?.displayName !== undefined ? { display_name: user.displayName } : {}),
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
    const { insertRefreshToken } = await import('@bastion/auth-db');
    const familyId = randomUUID();
    const expiresAt = new Date(
      Date.now() + config.token.refreshTokenTtlSeconds * 1000,
    );

    await insertRefreshToken(db, {
      userId,
      tenantId,
      clientId: tenantId,
      familyId,
      tokenHash: refreshPair.hash,
      expiresAt,
    });

    const sessionExpiresAt = new Date(
      Date.now() + config.token.accessTokenTtlSeconds * 1000,
    );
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
      expiresIn: config.token.accessTokenTtlSeconds,
      refreshToken: refreshPair.token,
    };
  }

  return {
    initiateAuthorize,
    handleCallback,
    exchangeTicket,
    listLinkedAccounts,
    unlinkAccount,
  };
}

import { describe, it, expect, beforeEach, vi } from 'vitest';

import {
  createAuthService,
  clearAllLoginAttempts,
  clearAllResetTokens,
  clearAllVerificationTokens,
  setResetToken,
  setVerificationToken,
} from '../../../src/services/auth-service.js';

import type { AuthService } from '../../../src/services/auth-service.js';

vi.mock('@bastion/auth-db', () => ({
  findUserByEmail: vi.fn(),
  findUserById: vi.fn(),
  insertUser: vi.fn(),
  updateUser: vi.fn(),
  findCredentialsByUserAndType: vi.fn(),
  insertCredential: vi.fn(),
  updateCredential: vi.fn(),
  insertRefreshToken: vi.fn(),
  findRefreshTokenByHash: vi.fn(),
  revokeRefreshToken: vi.fn(),
  revokeTokenFamily: vi.fn(),
  revokeAllTokensByUser: vi.fn(),
  insertAuditLog: vi.fn(),
  countUsersByTenant: vi.fn(),
}));

const authDb = await import('@bastion/auth-db');
const findUserByEmail = vi.mocked(authDb.findUserByEmail);
const findUserById = vi.mocked(authDb.findUserById);
const insertUser = vi.mocked(authDb.insertUser);
const updateUser = vi.mocked(authDb.updateUser);
const findCredentialsByUserAndType = vi.mocked(authDb.findCredentialsByUserAndType);
const insertCredential = vi.mocked(authDb.insertCredential);
const updateCredential = vi.mocked(authDb.updateCredential);
const insertRefreshToken = vi.mocked(authDb.insertRefreshToken);
const findRefreshTokenByHash = vi.mocked(authDb.findRefreshTokenByHash);
const revokeRefreshToken = vi.mocked(authDb.revokeRefreshToken);
const revokeTokenFamily = vi.mocked(authDb.revokeTokenFamily);
const revokeAllTokensByUser = vi.mocked(authDb.revokeAllTokensByUser);
const insertAuditLog = vi.mocked(authDb.insertAuditLog);
const countUsersByTenant = vi.mocked(authDb.countUsersByTenant);

const TENANT_ID = 'tenant-123';
const USER_ID = 'user-456';

function createMockDeps() {
  return {
    db: {} as never,
    passwordService: {
      hashPassword: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: 'hashed-password' }),
      verifyPassword: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: true }),
      needsRehash: vi.fn().mockReturnValue(false),
      validatePolicy: vi.fn().mockReturnValue({ _tag: 'Ok' as const, value: [] }),
      checkBreach: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: false }),
    },
    tokenService: {
      createAccessToken: vi
        .fn()
        .mockResolvedValue({ _tag: 'Ok' as const, value: 'access-token-jwt' }),
      verifyAccessToken: vi.fn(),
      createIdToken: vi.fn(),
      verifyIdToken: vi.fn(),
      generateRefreshToken: vi.fn().mockReturnValue({
        _tag: 'Ok' as const,
        value: { token: 'raw-refresh-token', hash: 'hashed-refresh-token' },
      }),
      hashRefreshToken: vi.fn().mockReturnValue('hashed-refresh-token'),
      createRefreshTokenFamily: vi.fn(),
      validateRefreshTokenReuse: vi.fn(),
      createDPoPProof: vi.fn(),
      verifyDPoPProof: vi.fn(),
      getJWKS: vi.fn(),
    },
    sessionStore: {
      create: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: { id: 'session-1' } }),
      get: vi.fn(),
      touch: vi.fn(),
      destroy: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: true }),
      destroyAllForUser: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: 1 }),
      listForUser: vi.fn(),
    },
    accessTokenTtlSeconds: 900,
    refreshTokenTtlSeconds: 604800,
  };
}

function mockUser(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    email: 'user@example.com',
    emailVerified: false,
    displayName: 'Test User',
    avatarUrl: null,
    status: 'active' as const,
    tenantId: TENANT_ID,
    metadata: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function mockRefreshTokenRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'rt-1',
    userId: USER_ID,
    tenantId: TENANT_ID,
    clientId: TENANT_ID,
    familyId: 'family-1',
    tokenHash: 'hashed-refresh-token',
    expiresAt: new Date(Date.now() + 86400000),
    rotatedAt: null,
    revokedAt: null,
    revokeReason: null,
    createdAt: new Date(),
    ...overrides,
  };
}

describe('AuthService', () => {
  let deps: ReturnType<typeof createMockDeps>;
  let authService: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    clearAllLoginAttempts();
    clearAllResetTokens();
    clearAllVerificationTokens();

    deps = createMockDeps();
    authService = createAuthService(deps);

    insertRefreshToken.mockResolvedValue(mockRefreshTokenRow());
    insertAuditLog.mockResolvedValue({} as never);
    countUsersByTenant.mockResolvedValue(0);
  });

  describe('signIn', () => {
    it('should return tokens when given valid credentials', async () => {
      findUserByEmail.mockResolvedValue(mockUser());
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'password' as const,
          data: { hash: 'stored-hash' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);

      const result = await authService.signIn(
        { email: 'user@example.com', password: 'valid-password' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(result.accessToken).toBe('access-token-jwt');
      expect(result.tokenType).toBe('Bearer');
      expect(result.expiresIn).toBe(900);
      expect(result.refreshToken).toBe('raw-refresh-token');
      expect(deps.passwordService.verifyPassword).toHaveBeenCalledWith(
        'stored-hash',
        'valid-password',
      );
    });

    it('should throw AuthenticationError when user is not found', async () => {
      findUserByEmail.mockResolvedValue(undefined);

      await expect(
        authService.signIn(
          { email: 'missing@example.com', password: 'password' },
          TENANT_ID,
          '127.0.0.1',
          'test-agent',
        ),
      ).rejects.toThrow('Invalid credentials.');
    });

    it('should throw AuthenticationError when account is inactive', async () => {
      findUserByEmail.mockResolvedValue(mockUser({ status: 'suspended' }));

      await expect(
        authService.signIn(
          { email: 'user@example.com', password: 'password' },
          TENANT_ID,
          '127.0.0.1',
          'test-agent',
        ),
      ).rejects.toThrow('Account is not active.');
    });

    it('should throw AuthenticationError when no password credential exists', async () => {
      findUserByEmail.mockResolvedValue(mockUser());
      findCredentialsByUserAndType.mockResolvedValue([]);

      await expect(
        authService.signIn(
          { email: 'user@example.com', password: 'password' },
          TENANT_ID,
          '127.0.0.1',
          'test-agent',
        ),
      ).rejects.toThrow('Invalid credentials.');
    });

    it('should throw AuthenticationError when password does not match', async () => {
      findUserByEmail.mockResolvedValue(mockUser());
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'password' as const,
          data: { hash: 'stored-hash' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);
      deps.passwordService.verifyPassword.mockResolvedValue({ _tag: 'Ok', value: false });

      await expect(
        authService.signIn(
          { email: 'user@example.com', password: 'wrong-password' },
          TENANT_ID,
          '127.0.0.1',
          'test-agent',
        ),
      ).rejects.toThrow('Invalid credentials.');
    });

    it('should throw InternalError when password verification fails', async () => {
      findUserByEmail.mockResolvedValue(mockUser());
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'password' as const,
          data: { hash: 'stored-hash' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);
      deps.passwordService.verifyPassword.mockResolvedValue({
        _tag: 'Err',
        error: new Error('Argon2 error'),
      });

      await expect(
        authService.signIn(
          { email: 'user@example.com', password: 'password' },
          TENANT_ID,
          '127.0.0.1',
          'test-agent',
        ),
      ).rejects.toThrow('Password verification failed.');
    });

    it('should lock account after too many failed attempts', async () => {
      findUserByEmail.mockResolvedValue(undefined);

      for (let i = 0; i < 5; i++) {
        await expect(
          authService.signIn(
            { email: 'user@example.com', password: 'wrong' },
            TENANT_ID,
            '127.0.0.1',
            'test-agent',
          ),
        ).rejects.toThrow('Invalid credentials.');
      }

      await expect(
        authService.signIn(
          { email: 'user@example.com', password: 'wrong' },
          TENANT_ID,
          '127.0.0.1',
          'test-agent',
        ),
      ).rejects.toThrow('Account is temporarily locked');
    });

    it('should rehash password when needsRehash returns true', async () => {
      findUserByEmail.mockResolvedValue(mockUser());
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'password' as const,
          data: { hash: 'old-hash' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);
      deps.passwordService.needsRehash.mockReturnValue(true);
      updateCredential.mockResolvedValue({} as never);

      await authService.signIn(
        { email: 'user@example.com', password: 'valid-password' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(updateCredential).toHaveBeenCalled();
    });

    it('should return MFA challenge when user has MFA enabled', async () => {
      const mfaServerService = {
        hasMFAEnabled: vi.fn().mockResolvedValue(true),
        createChallenge: vi.fn().mockResolvedValue({
          mfaRequired: true,
          mfaChallengeToken: 'challenge-token',
          availableMethods: ['totp'],
        }),
        enrollTOTP: vi.fn(),
        verifyTOTPEnrollment: vi.fn(),
        disableTOTP: vi.fn(),
        generateBackupCodes: vi.fn(),
        getStatus: vi.fn(),
        verifyChallenge: vi.fn(),
      };
      const mfaDeps = { ...deps, mfaServerService };
      const mfaAuthService = createAuthService(mfaDeps);

      findUserByEmail.mockResolvedValue(mockUser());
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'password' as const,
          data: { hash: 'stored-hash' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);

      const result = await mfaAuthService.signIn(
        { email: 'user@example.com', password: 'valid-password' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect('mfaRequired' in result && result.mfaRequired).toBe(true);
      expect('mfaChallengeToken' in result && result.mfaChallengeToken).toBe('challenge-token');
      expect(mfaServerService.hasMFAEnabled).toHaveBeenCalledWith(USER_ID);
      expect(mfaServerService.createChallenge).toHaveBeenCalledWith(
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );
    });

    it('should return tokens when user has MFA service but MFA not enabled', async () => {
      const mfaServerService = {
        hasMFAEnabled: vi.fn().mockResolvedValue(false),
        createChallenge: vi.fn(),
        enrollTOTP: vi.fn(),
        verifyTOTPEnrollment: vi.fn(),
        disableTOTP: vi.fn(),
        generateBackupCodes: vi.fn(),
        getStatus: vi.fn(),
        verifyChallenge: vi.fn(),
      };
      const mfaDeps = { ...deps, mfaServerService };
      const mfaAuthService = createAuthService(mfaDeps);

      findUserByEmail.mockResolvedValue(mockUser());
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'password' as const,
          data: { hash: 'stored-hash' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);

      const result = await mfaAuthService.signIn(
        { email: 'user@example.com', password: 'valid-password' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect('accessToken' in result && result.accessToken).toBe('access-token-jwt');
      expect(mfaServerService.createChallenge).not.toHaveBeenCalled();
    });
  });

  describe('signUp', () => {
    it('should create user and return tokens when registration succeeds', async () => {
      findUserByEmail.mockResolvedValue(undefined);
      insertUser.mockResolvedValue(mockUser());
      insertCredential.mockResolvedValue({} as never);

      const result = await authService.signUp(
        { email: 'new@example.com', password: 'StrongP@ss123!', displayName: 'New User' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(result.accessToken).toBe('access-token-jwt');
      expect(result.refreshToken).toBe('raw-refresh-token');
      expect(insertUser).toHaveBeenCalled();
      expect(insertCredential).toHaveBeenCalled();
    });

    it('should throw ConflictError when email is already registered', async () => {
      findUserByEmail.mockResolvedValue(mockUser());

      await expect(
        authService.signUp(
          { email: 'existing@example.com', password: 'StrongP@ss123!', displayName: 'User' },
          TENANT_ID,
          '127.0.0.1',
          'test-agent',
        ),
      ).rejects.toThrow('Email is already registered.');
    });

    it('should throw when password hashing fails', async () => {
      findUserByEmail.mockResolvedValue(undefined);
      deps.passwordService.hashPassword.mockResolvedValue({
        _tag: 'Err',
        error: { message: 'Policy violation' } as never,
      });

      await expect(
        authService.signUp(
          { email: 'new@example.com', password: 'weak', displayName: 'User' },
          TENANT_ID,
          '127.0.0.1',
          'test-agent',
        ),
      ).rejects.toBeDefined();
    });

    it('should grant admin and member tuples when first user in tenant', async () => {
      const mockAuthzClient = { writeTuple: vi.fn().mockResolvedValue(undefined) };
      const authzDeps = { ...deps, authzClient: mockAuthzClient as never };
      const svc = createAuthService(authzDeps);

      findUserByEmail.mockResolvedValue(undefined);
      countUsersByTenant.mockResolvedValue(0);
      insertUser.mockResolvedValue(mockUser());
      insertCredential.mockResolvedValue({} as never);

      await svc.signUp(
        { email: 'first@example.com', password: 'StrongP@ss123!', displayName: 'First' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(mockAuthzClient.writeTuple).toHaveBeenCalledTimes(3);
      expect(mockAuthzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'admin',
        object: `tenant:${TENANT_ID}`,
      });
      expect(mockAuthzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'member',
        object: `tenant:${TENANT_ID}`,
      });
      expect(mockAuthzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'admin',
        object: 'system:platform',
      });
    });

    it('should grant only member tuple when tenant already has users', async () => {
      const mockAuthzClient = { writeTuple: vi.fn().mockResolvedValue(undefined) };
      const authzDeps = { ...deps, authzClient: mockAuthzClient as never };
      const svc = createAuthService(authzDeps);

      findUserByEmail.mockResolvedValue(undefined);
      countUsersByTenant.mockResolvedValue(3);
      insertUser.mockResolvedValue(mockUser());
      insertCredential.mockResolvedValue({} as never);

      await svc.signUp(
        { email: 'second@example.com', password: 'StrongP@ss123!', displayName: 'Second' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(mockAuthzClient.writeTuple).toHaveBeenCalledTimes(1);
      expect(mockAuthzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'member',
        object: `tenant:${TENANT_ID}`,
      });
    });

    it('should succeed even when writeTuple throws', async () => {
      const mockAuthzClient = {
        writeTuple: vi.fn().mockRejectedValue(new Error('OpenFGA down')),
      };
      const authzDeps = { ...deps, authzClient: mockAuthzClient as never };
      const svc = createAuthService(authzDeps);

      findUserByEmail.mockResolvedValue(undefined);
      countUsersByTenant.mockResolvedValue(0);
      insertUser.mockResolvedValue(mockUser());
      insertCredential.mockResolvedValue({} as never);

      const result = await svc.signUp(
        { email: 'new@example.com', password: 'StrongP@ss123!', displayName: 'New' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(result.accessToken).toBe('access-token-jwt');
    });

    it('should succeed when authzClient is undefined', async () => {
      findUserByEmail.mockResolvedValue(undefined);
      countUsersByTenant.mockResolvedValue(0);
      insertUser.mockResolvedValue(mockUser());
      insertCredential.mockResolvedValue({} as never);

      const result = await authService.signUp(
        { email: 'new@example.com', password: 'StrongP@ss123!', displayName: 'New' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(result.accessToken).toBe('access-token-jwt');
    });
  });

  describe('refreshTokens', () => {
    it('should rotate tokens and return new token pair', async () => {
      findRefreshTokenByHash.mockResolvedValue(mockRefreshTokenRow());
      findUserById.mockResolvedValue(mockUser());
      revokeRefreshToken.mockResolvedValue({} as never);

      const result = await authService.refreshTokens('raw-refresh-token', TENANT_ID);

      expect(result.accessToken).toBe('access-token-jwt');
      expect(result.refreshToken).toBe('raw-refresh-token');
      expect(revokeRefreshToken).toHaveBeenCalledWith(expect.anything(), 'rt-1', 'rotation');
      expect(insertRefreshToken).toHaveBeenCalled();
    });

    it('should throw AuthenticationError when refresh token is not found', async () => {
      findRefreshTokenByHash.mockResolvedValue(undefined);

      await expect(authService.refreshTokens('invalid-token', TENANT_ID)).rejects.toThrow(
        'Invalid refresh token.',
      );
    });

    it('should throw AuthenticationError when tenant does not match', async () => {
      findRefreshTokenByHash.mockResolvedValue(mockRefreshTokenRow({ tenantId: 'other-tenant' }));

      await expect(authService.refreshTokens('token', TENANT_ID)).rejects.toThrow(
        'Invalid refresh token.',
      );
    });

    it('should throw AuthenticationError when refresh token is expired', async () => {
      findRefreshTokenByHash.mockResolvedValue(
        mockRefreshTokenRow({ expiresAt: new Date(Date.now() - 1000) }),
      );
      revokeRefreshToken.mockResolvedValue({} as never);

      await expect(authService.refreshTokens('token', TENANT_ID)).rejects.toThrow(
        'Refresh token has expired.',
      );
    });
  });

  describe('revokeToken', () => {
    it('should revoke token family when token is found', async () => {
      findRefreshTokenByHash.mockResolvedValue(mockRefreshTokenRow());
      revokeTokenFamily.mockResolvedValue(1);

      await authService.revokeToken('some-token', 'refresh_token', TENANT_ID);

      expect(revokeTokenFamily).toHaveBeenCalledWith(expect.anything(), 'family-1', 'admin');
    });

    it('should succeed silently when token is not found (RFC 7009)', async () => {
      findRefreshTokenByHash.mockResolvedValue(undefined);

      await expect(
        authService.revokeToken('invalid-token', undefined, TENANT_ID),
      ).resolves.toBeUndefined();
    });

    it('should not revoke when tenant does not match', async () => {
      findRefreshTokenByHash.mockResolvedValue(mockRefreshTokenRow({ tenantId: 'other-tenant' }));

      await authService.revokeToken('some-token', undefined, TENANT_ID);

      expect(revokeTokenFamily).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('should destroy session and revoke refresh token', async () => {
      findRefreshTokenByHash.mockResolvedValue(mockRefreshTokenRow());
      revokeRefreshToken.mockResolvedValue({} as never);

      await authService.logout(USER_ID, TENANT_ID, 'session-1', 'raw-refresh-token');

      expect(deps.sessionStore.destroy).toHaveBeenCalledWith('session-1');
      expect(revokeRefreshToken).toHaveBeenCalledWith(expect.anything(), 'rt-1', 'logout');
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should skip session destroy when sessionId is null', async () => {
      await authService.logout(USER_ID, TENANT_ID, null, undefined);

      expect(deps.sessionStore.destroy).not.toHaveBeenCalled();
    });

    it('should skip refresh token revoke when not provided', async () => {
      await authService.logout(USER_ID, TENANT_ID, null, undefined);

      expect(findRefreshTokenByHash).not.toHaveBeenCalled();
    });
  });

  describe('requestPasswordReset', () => {
    it('should return a reset token when user exists', async () => {
      findUserByEmail.mockResolvedValue(mockUser());

      const token = await authService.requestPasswordReset('user@example.com', TENANT_ID);

      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should return null when user does not exist', async () => {
      findUserByEmail.mockResolvedValue(undefined);

      const token = await authService.requestPasswordReset('missing@example.com', TENANT_ID);

      expect(token).toBeNull();
    });
  });

  describe('resetPassword', () => {
    it('should reset password and revoke all tokens', async () => {
      setResetToken('valid-token', USER_ID, TENANT_ID, Date.now() + 3600000);
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'password' as const,
          data: { hash: 'old-hash' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);
      updateCredential.mockResolvedValue({} as never);
      revokeAllTokensByUser.mockResolvedValue(1);

      await authService.resetPassword('valid-token', 'NewStrongP@ss123!', TENANT_ID);

      expect(deps.passwordService.hashPassword).toHaveBeenCalledWith('NewStrongP@ss123!');
      expect(updateCredential).toHaveBeenCalled();
      expect(revokeAllTokensByUser).toHaveBeenCalled();
      expect(deps.sessionStore.destroyAllForUser).toHaveBeenCalled();
    });

    it('should throw AuthenticationError when reset token is invalid', async () => {
      await expect(
        authService.resetPassword('invalid-token', 'NewPass123!', TENANT_ID),
      ).rejects.toThrow('Invalid or expired reset token.');
    });

    it('should throw AuthenticationError when reset token is expired', async () => {
      setResetToken('expired-token', USER_ID, TENANT_ID, Date.now() - 1000);

      await expect(
        authService.resetPassword('expired-token', 'NewPass123!', TENANT_ID),
      ).rejects.toThrow('Reset token has expired.');
    });

    it('should create credential when none exists', async () => {
      setResetToken('valid-token', USER_ID, TENANT_ID, Date.now() + 3600000);
      findCredentialsByUserAndType.mockResolvedValue([]);
      insertCredential.mockResolvedValue({} as never);
      revokeAllTokensByUser.mockResolvedValue(0);

      await authService.resetPassword('valid-token', 'NewStrongP@ss123!', TENANT_ID);

      expect(insertCredential).toHaveBeenCalled();
    });
  });

  describe('verifyEmail', () => {
    it('should verify email and update user', async () => {
      setVerificationToken('verify-token', USER_ID, TENANT_ID, Date.now() + 3600000);
      updateUser.mockResolvedValue(mockUser({ emailVerified: true }));

      await authService.verifyEmail('verify-token', TENANT_ID);

      expect(updateUser).toHaveBeenCalledWith(expect.anything(), USER_ID, { emailVerified: true });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw AuthenticationError when verification token is invalid', async () => {
      await expect(authService.verifyEmail('invalid-token', TENANT_ID)).rejects.toThrow(
        'Invalid or expired verification token.',
      );
    });

    it('should throw AuthenticationError when verification token is expired', async () => {
      setVerificationToken('expired-token', USER_ID, TENANT_ID, Date.now() - 1000);

      await expect(authService.verifyEmail('expired-token', TENANT_ID)).rejects.toThrow(
        'Verification token has expired.',
      );
    });

    it('should throw AuthenticationError when tenant does not match', async () => {
      setVerificationToken('token', USER_ID, 'other-tenant', Date.now() + 3600000);

      await expect(authService.verifyEmail('token', TENANT_ID)).rejects.toThrow(
        'Invalid or expired verification token.',
      );
    });
  });
});

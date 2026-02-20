import { describe, it, expect, beforeEach, vi } from 'vitest';

import { createSocialAuthService } from '../../../src/services/social-auth-service.js';

import type { SocialAuthService } from '../../../src/services/social-auth-service.js';
import type { AppConfig } from '../../../src/config/index.js';

vi.mock('@bastion/auth-db', () => ({
  findFederatedIdentityByProviderSubject: vi.fn(),
  findFederatedIdentitiesByUser: vi.fn(),
  findFederatedIdentitiesByEmail: vi.fn(),
  insertFederatedIdentity: vi.fn(),
  updateFederatedIdentity: vi.fn(),
  deleteFederatedIdentity: vi.fn(),
  findUserByEmail: vi.fn(),
  findUserById: vi.fn(),
  insertUser: vi.fn(),
  insertAuditLog: vi.fn(),
  countUsersByTenant: vi.fn(),
  findCredentialsByUserAndType: vi.fn(),
  insertRefreshToken: vi.fn(),
}));

vi.mock('@bastion/auth-core', () => ({
  generatePKCECodeVerifier: vi.fn().mockReturnValue('test-code-verifier'),
  generateOAuthState: vi.fn().mockReturnValue('test-state'),
  generateOAuthNonce: vi.fn().mockReturnValue('test-nonce'),
  createOIDCClient: vi.fn(),
  createOAuthStateManager: vi.fn(),
}));

const authDb = await import('@bastion/auth-db');
const findFederatedIdentityByProviderSubject = vi.mocked(
  authDb.findFederatedIdentityByProviderSubject,
);
const findFederatedIdentitiesByUser = vi.mocked(authDb.findFederatedIdentitiesByUser);
const insertFederatedIdentity = vi.mocked(authDb.insertFederatedIdentity);
const updateFederatedIdentity = vi.mocked(authDb.updateFederatedIdentity);
const deleteFederatedIdentity = vi.mocked(authDb.deleteFederatedIdentity);
const findUserByEmail = vi.mocked(authDb.findUserByEmail);
const findUserById = vi.mocked(authDb.findUserById);
const insertUser = vi.mocked(authDb.insertUser);
const insertAuditLog = vi.mocked(authDb.insertAuditLog);
const countUsersByTenant = vi.mocked(authDb.countUsersByTenant);
const findCredentialsByUserAndType = vi.mocked(authDb.findCredentialsByUserAndType);
const insertRefreshToken = vi.mocked(authDb.insertRefreshToken);

const TENANT_ID = 'tenant-123';
const USER_ID = 'user-456';

function createMockConfig(): AppConfig {
  return {
    database: { url: 'postgres://test', poolMin: 2, poolMax: 10 },
    valkey: { url: 'redis://test', keyPrefix: 'bastion:' },
    openfga: { apiUrl: 'http://localhost:8080', storeId: 'test-store' },
    token: {
      signingAlgorithm: 'ES256',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604800,
      issuer: 'https://auth.example.com',
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      nodeEnv: 'test',
      logLevel: 'info',
      corsOrigins: ['http://localhost:3000'],
    },
    observability: { otlpEndpoint: 'http://localhost:4318', serviceName: 'bastion-auth' },
    session: { cookieName: 'bastion_sid', ttlSeconds: 604800 },
    rateLimit: { globalMax: 100, globalWindow: '1 minute' },
    socialAuth: {
      enabled: true,
      callbackUrl: 'http://localhost:3000/api/v1/auth/social/callback',
      uiRedirectUrl: 'http://localhost:5173/auth/social/complete',
      google: {
        clientId: 'test-google-client-id',
        clientSecret: 'test-google-secret',
      },
    },
  };
}

function createMockValkeyStore() {
  const store = new Map<string, string>();
  return {
    set: vi.fn(async (...args: unknown[]) => {
      const key = args[0] as string;
      const value = args[1] as string;
      store.set(key, value);
      return 'OK';
    }),
    getdel: vi.fn(async (key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return value;
    }),
    _store: store,
  };
}

function createMockDeps(overrides: Record<string, unknown> = {}) {
  const mockOidcClient = {
    buildAuthorizationUrl: vi
      .fn()
      .mockResolvedValue({ _tag: 'Ok' as const, value: 'https://accounts.google.com/o/oauth2/auth?state=abc' }),
    exchangeCode: vi.fn().mockResolvedValue({
      _tag: 'Ok' as const,
      value: {
        userInfo: {
          sub: 'google-sub-123',
          email: 'user@example.com',
          emailVerified: true,
          name: 'Test User',
          picture: 'https://example.com/pic.jpg',
          rawProfile: { sub: 'google-sub-123', email: 'user@example.com' },
        },
        providerAccessToken: 'provider-at',
      },
    }),
  };

  const mockStateManager = {
    create: vi
      .fn()
      .mockResolvedValue({ _tag: 'Ok' as const, value: 'state-token-abc' }),
    consume: vi.fn().mockResolvedValue({
      _tag: 'Ok' as const,
      value: {
        codeVerifier: 'test-code-verifier',
        nonce: 'test-nonce',
        tenantId: TENANT_ID,
        provider: 'google',
        ipAddress: '127.0.0.1',
        userAgent: 'test-agent',
      },
    }),
  };

  const mockTokenService = {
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
  };

  const mockSessionStore = {
    create: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: { id: 'session-1' } }),
    get: vi.fn(),
    touch: vi.fn(),
    destroy: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: true }),
    destroyAllForUser: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: 1 }),
    listForUser: vi.fn(),
  };

  const mockValkey = createMockValkeyStore();

  return {
    db: {} as never,
    oidcClient: mockOidcClient,
    stateManager: mockStateManager,
    tokenService: mockTokenService,
    sessionStore: mockSessionStore,
    valkey: mockValkey as never,
    config: createMockConfig(),
    ...overrides,
  };
}

function mockUser(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    email: 'user@example.com',
    emailVerified: true,
    displayName: 'Test User',
    avatarUrl: null,
    status: 'active' as const,
    tenantId: TENANT_ID,
    metadata: {},
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

function mockFederatedIdentity(overrides: Record<string, unknown> = {}) {
  return {
    id: 'fi-001',
    userId: USER_ID,
    tenantId: TENANT_ID,
    provider: 'google' as const,
    providerSubjectId: 'google-sub-123',
    providerEmail: 'user@example.com',
    providerProfile: {},
    createdAt: new Date('2024-01-01T00:00:00Z'),
    lastUsedAt: null,
    ...overrides,
  };
}

describe('SocialAuthService', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // WHY: Default mock returns for common queries
    findUserById.mockResolvedValue(mockUser());
    insertRefreshToken.mockResolvedValue(undefined as never);
    insertAuditLog.mockResolvedValue(undefined as never);
    countUsersByTenant.mockResolvedValue(1);
  });

  describe('initiateAuthorize', () => {
    it('should return a redirect URL on success', async () => {
      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      const url = await service.initiateAuthorize(
        { provider: 'google' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(typeof url).toBe('string');
      expect(url).toBe('https://accounts.google.com/o/oauth2/auth?state=abc');
    });

    it('should call stateManager.create with correct data', async () => {
      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      await service.initiateAuthorize(
        { provider: 'google' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(deps.stateManager.create).toHaveBeenCalledOnce();
      const stateData = deps.stateManager.create.mock.calls[0]![0];
      expect(stateData).toMatchObject({
        tenantId: TENANT_ID,
        provider: 'google',
        ipAddress: '127.0.0.1',
        userAgent: 'test-agent',
      });
      expect(typeof stateData.codeVerifier).toBe('string');
      expect(typeof stateData.nonce).toBe('string');
    });

    it('should call buildAuthorizationUrl with PKCE and scopes', async () => {
      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      await service.initiateAuthorize(
        { provider: 'google' },
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(deps.oidcClient.buildAuthorizationUrl).toHaveBeenCalledOnce();
      const params = deps.oidcClient.buildAuthorizationUrl.mock.calls[0]![0];
      expect(typeof params.codeVerifier).toBe('string');
      expect(typeof params.state).toBe('string');
    });

    it('should throw when stateManager.create fails', async () => {
      const deps = createMockDeps();
      const { InternalError } = await import('@bastion/auth-types');
      deps.stateManager.create.mockResolvedValue({
        _tag: 'Err' as const,
        error: new InternalError('Redis error', 'OAUTH_STATE_CREATE_FAILED'),
      });
      const service = createSocialAuthService(deps);

      await expect(
        service.initiateAuthorize({ provider: 'google' }, TENANT_ID, '127.0.0.1', 'test-agent'),
      ).rejects.toThrow('Redis error');
    });

    it('should throw when buildAuthorizationUrl fails', async () => {
      const deps = createMockDeps();
      const { InternalError } = await import('@bastion/auth-types');
      deps.oidcClient.buildAuthorizationUrl.mockResolvedValue({
        _tag: 'Err' as const,
        error: new InternalError('OIDC error', 'OIDC_AUTH_URL_FAILED'),
      });
      const service = createSocialAuthService(deps);

      await expect(
        service.initiateAuthorize({ provider: 'google' }, TENANT_ID, '127.0.0.1', 'test-agent'),
      ).rejects.toThrow('OIDC error');
    });
  });

  describe('handleCallback', () => {
    it('should return UI redirect URL with ticket when existing identity found', async () => {
      findFederatedIdentityByProviderSubject.mockResolvedValue(mockFederatedIdentity());
      updateFederatedIdentity.mockResolvedValue(mockFederatedIdentity());

      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      const redirectUrl = await service.handleCallback(
        'auth-code-123',
        'state-token-abc',
        'http://localhost:3000/api/v1/auth/social/callback?code=auth-code-123&state=state-token-abc',
      );

      expect(redirectUrl).toContain('http://localhost:5173/auth/social/complete');
      expect(redirectUrl).toContain('ticket=');
    });

    it('should auto-link when provider email matches existing user', async () => {
      findFederatedIdentityByProviderSubject.mockResolvedValue(undefined);
      findUserByEmail.mockResolvedValue(mockUser());
      insertFederatedIdentity.mockResolvedValue(mockFederatedIdentity());

      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      const redirectUrl = await service.handleCallback(
        'auth-code-123',
        'state-token-abc',
        'http://localhost:3000/api/v1/auth/social/callback?code=auth-code-123&state=state-token-abc',
      );

      expect(redirectUrl).toContain('ticket=');
      expect(insertFederatedIdentity).toHaveBeenCalledOnce();
      expect(insertAuditLog).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ action: 'user.social_account_linked' }),
      );
    });

    it('should create new user when no existing match found', async () => {
      findFederatedIdentityByProviderSubject.mockResolvedValue(undefined);
      findUserByEmail.mockResolvedValue(undefined);
      insertUser.mockResolvedValue(mockUser());
      insertFederatedIdentity.mockResolvedValue(mockFederatedIdentity());

      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      const redirectUrl = await service.handleCallback(
        'auth-code-123',
        'state-token-abc',
        'http://localhost:3000/api/v1/auth/social/callback?code=auth-code-123&state=state-token-abc',
      );

      expect(redirectUrl).toContain('ticket=');
      expect(insertUser).toHaveBeenCalledOnce();
      expect(insertFederatedIdentity).toHaveBeenCalledOnce();
      expect(insertAuditLog).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ action: 'user.social_signed_up' }),
      );
    });

    it('should throw when state is invalid or expired', async () => {
      const deps = createMockDeps();
      deps.stateManager.consume.mockResolvedValue({
        _tag: 'Ok' as const,
        value: null,
      });
      const service = createSocialAuthService(deps);

      await expect(
        service.handleCallback(
          'auth-code-123',
          'invalid-state',
          'http://localhost:3000/callback?code=auth-code-123&state=invalid-state',
        ),
      ).rejects.toThrow('Invalid or expired OAuth state.');
    });

    it('should throw when code exchange fails', async () => {
      const deps = createMockDeps();
      const { InternalError } = await import('@bastion/auth-types');
      deps.oidcClient.exchangeCode.mockResolvedValue({
        _tag: 'Err' as const,
        error: new InternalError('Exchange failed', 'OIDC_CODE_EXCHANGE_FAILED'),
      });
      const service = createSocialAuthService(deps);

      await expect(
        service.handleCallback(
          'auth-code-123',
          'state-token-abc',
          'http://localhost:3000/callback?code=auth-code-123&state=state-token-abc',
        ),
      ).rejects.toThrow('Exchange failed');
    });
  });

  describe('exchangeTicket', () => {
    it('should return token response for valid ticket', async () => {
      const deps = createMockDeps();
      const tokenData = {
        accessToken: 'at-jwt',
        tokenType: 'Bearer' as const,
        expiresIn: 900,
        refreshToken: 'rt-raw',
      };
      // Pre-populate the mock Valkey with a ticket
      const mockValkey = deps.valkey as unknown as ReturnType<typeof createMockValkeyStore>;
      mockValkey._store.set('bastion:social-ticket:valid-ticket', JSON.stringify(tokenData));

      const service = createSocialAuthService(deps);
      const result = await service.exchangeTicket('valid-ticket');

      expect(result).toEqual(tokenData);
    });

    it('should throw for invalid ticket', async () => {
      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      await expect(
        service.exchangeTicket('non-existent-ticket'),
      ).rejects.toThrow('Invalid or expired social auth ticket.');
    });

    it('should consume ticket only once (single-use)', async () => {
      const deps = createMockDeps();
      const tokenData = {
        accessToken: 'at-jwt',
        tokenType: 'Bearer' as const,
        expiresIn: 900,
        refreshToken: 'rt-raw',
      };
      const mockValkey = deps.valkey as unknown as ReturnType<typeof createMockValkeyStore>;
      mockValkey._store.set('bastion:social-ticket:once-ticket', JSON.stringify(tokenData));

      const service = createSocialAuthService(deps);

      // First exchange succeeds
      const result = await service.exchangeTicket('once-ticket');
      expect(result.accessToken).toBe('at-jwt');

      // Second exchange fails (ticket consumed)
      await expect(
        service.exchangeTicket('once-ticket'),
      ).rejects.toThrow('Invalid or expired social auth ticket.');
    });
  });

  describe('listLinkedAccounts', () => {
    it('should return linked accounts for user', async () => {
      findFederatedIdentitiesByUser.mockResolvedValue([
        mockFederatedIdentity(),
        mockFederatedIdentity({
          id: 'fi-002',
          provider: 'google',
          providerEmail: 'other@example.com',
        }),
      ]);

      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      const accounts = await service.listLinkedAccounts(USER_ID);

      expect(accounts).toHaveLength(2);
      expect(accounts[0]!.id).toBe('fi-001');
      expect(accounts[0]!.provider).toBe('google');
    });

    it('should return empty array when no linked accounts', async () => {
      findFederatedIdentitiesByUser.mockResolvedValue([]);

      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      const accounts = await service.listLinkedAccounts(USER_ID);

      expect(accounts).toHaveLength(0);
    });
  });

  describe('unlinkAccount', () => {
    it('should unlink account when user has password credential', async () => {
      findFederatedIdentitiesByUser.mockResolvedValue([mockFederatedIdentity()]);
      findCredentialsByUserAndType.mockResolvedValue([
        { id: 'cred-1', userId: USER_ID, type: 'password', data: { hash: 'h' }, createdAt: new Date(), lastUsedAt: null },
      ] as never);
      deleteFederatedIdentity.mockResolvedValue(mockFederatedIdentity());

      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      await service.unlinkAccount(USER_ID, 'fi-001');

      expect(deleteFederatedIdentity).toHaveBeenCalledWith(expect.anything(), 'fi-001');
      expect(insertAuditLog).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ action: 'user.social_account_unlinked' }),
      );
    });

    it('should unlink account when user has multiple social identities', async () => {
      findFederatedIdentitiesByUser.mockResolvedValue([
        mockFederatedIdentity(),
        mockFederatedIdentity({ id: 'fi-002', providerEmail: 'other@example.com' }),
      ]);
      findCredentialsByUserAndType.mockResolvedValue([]);
      deleteFederatedIdentity.mockResolvedValue(mockFederatedIdentity());

      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      await service.unlinkAccount(USER_ID, 'fi-001');

      expect(deleteFederatedIdentity).toHaveBeenCalledWith(expect.anything(), 'fi-001');
    });

    it('should throw when unlinking only auth method', async () => {
      findFederatedIdentitiesByUser.mockResolvedValue([mockFederatedIdentity()]);
      findCredentialsByUserAndType.mockResolvedValue([]);

      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      await expect(
        service.unlinkAccount(USER_ID, 'fi-001'),
      ).rejects.toThrow('Cannot unlink the only authentication method.');
    });

    it('should throw when federated identity not found', async () => {
      findFederatedIdentitiesByUser.mockResolvedValue([]);

      const deps = createMockDeps();
      const service = createSocialAuthService(deps);

      await expect(
        service.unlinkAccount(USER_ID, 'fi-999'),
      ).rejects.toThrow('Federated identity not found.');
    });
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { AuthenticationError, AuthorizationError } from '@bastion/auth-types';

import { registerErrorHandler } from '../../src/middleware/error-handler.js';
import { authRoutes } from '../../src/routes/auth.js';
import { sessionRoutes } from '../../src/routes/sessions.js';
import { mfaRoutes } from '../../src/routes/mfa.js';
import { adminRoutes } from '../../src/routes/admin.js';

import type { AuthService } from '../../src/services/auth-service.js';
import type { MFAServerService } from '../../src/services/mfa-service.js';
import type { AdminService } from '../../src/services/admin-service.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type { SessionStore } from '@bastion/auth-core';
import type { FastifyInstance } from 'fastify';

function createMockAuthService(): AuthService {
  return {
    signIn: vi.fn().mockResolvedValue({
      accessToken: 'at-jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'rt-raw',
    }),
    signUp: vi.fn().mockResolvedValue({
      accessToken: 'at-jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'rt-raw',
    }),
    refreshTokens: vi.fn().mockResolvedValue({
      accessToken: 'new-at-jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'new-rt-raw',
    }),
    revokeToken: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    requestPasswordReset: vi.fn().mockResolvedValue(null),
    resetPassword: vi.fn().mockResolvedValue(undefined),
    verifyEmail: vi.fn().mockResolvedValue(undefined),
    registerTenant: vi.fn().mockResolvedValue({
      tokens: { accessToken: 'at-jwt', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'rt-raw' },
      tenant: { id: 'tenant-new', name: 'Acme Corp', slug: 'acme-corp', plan: 'free' },
      user: { id: 'user-new', email: 'admin@acme.com', displayName: 'Admin', emailVerified: false },
    }),
  };
}

function createMockSessionStore(): SessionStore {
  return {
    create: vi.fn().mockResolvedValue({ _tag: 'Ok', value: { id: 'sess-1' } }),
    get: vi.fn().mockResolvedValue({
      _tag: 'Ok',
      value: {
        id: 'sess-1',
        userId: 'user-123',
        tenantId: 'tenant-123',
        ipAddress: '127.0.0.1',
        userAgent: 'test',
        expiresAt: new Date(Date.now() + 86400000),
        createdAt: new Date(),
        lastActiveAt: new Date(),
      },
    }),
    destroy: vi.fn().mockResolvedValue({ _tag: 'Ok', value: true }),
    listForUser: vi.fn().mockResolvedValue({ _tag: 'Ok', value: [] }),
    destroyAllForUser: vi.fn().mockResolvedValue({ _tag: 'Ok', value: 0 }),
    touch: vi.fn().mockResolvedValue({ _tag: 'Ok', value: true }),
  } as unknown as SessionStore;
}

function createMockMFAService(): MFAServerService {
  return {
    hasMFAEnabled: vi.fn().mockResolvedValue(false),
    getStatus: vi.fn().mockResolvedValue({ totp: false, webauthn: false, backupCodes: false }),
    enrollTOTP: vi.fn(),
    verifyTOTPEnrollment: vi.fn(),
    disableTOTP: vi.fn(),
    generateBackupCodes: vi.fn(),
    createChallenge: vi.fn(),
    verifyChallenge: vi.fn(),
  };
}

function createMockAdminService(): AdminService {
  return {
    createUser: vi.fn(),
    listUsers: vi.fn().mockResolvedValue({ data: [], total: 0 }),
    getUser: vi.fn(),
    updateUser: vi.fn(),
    deleteUser: vi.fn(),
    listUserRoles: vi.fn().mockResolvedValue([]),
    createTenant: vi.fn(),
    getTenant: vi.fn(),
    deleteTenant: vi.fn(),
    createClient: vi.fn(),
    listClients: vi.fn().mockResolvedValue([]),
    getClient: vi.fn(),
    deleteClient: vi.fn(),
    createRole: vi.fn(),
    listRoles: vi.fn().mockResolvedValue([]),
    getRole: vi.fn(),
    deleteRole: vi.fn(),
    assignRole: vi.fn(),
    removeRole: vi.fn(),
    createPermission: vi.fn(),
  } as unknown as AdminService;
}

function createMockAuthzClient(): AuthzClient {
  return {
    check: vi.fn().mockResolvedValue(false),
  } as unknown as AuthzClient;
}

describe('Security: Auth Bypass Tests', () => {
  describe('protected routes require authentication', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = Fastify({ logger: false });
      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', null);

      registerErrorHandler(app);
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 401 for /logout without auth', async () => {
      await app.register(authRoutes, { authService: createMockAuthService() });
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        payload: {},
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return 401 for /sessions without auth', async () => {
      await app.register(sessionRoutes, { sessionStore: createMockSessionStore() });
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/sessions',
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return 401 for DELETE /sessions/:id without auth', async () => {
      await app.register(sessionRoutes, { sessionStore: createMockSessionStore() });
      await app.ready();

      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/sessions/some-session-id',
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return 401 for /mfa/status without auth', async () => {
      await app.register(mfaRoutes, { mfaServerService: createMockMFAService() });
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/mfa/status',
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return 401 for /mfa/totp/enroll without auth', async () => {
      await app.register(mfaRoutes, { mfaServerService: createMockMFAService() });
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/enroll',
        payload: { accountName: 'test@example.com' },
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return 401 for /mfa/backup-codes without auth', async () => {
      await app.register(mfaRoutes, { mfaServerService: createMockMFAService() });
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/backup-codes',
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return 401 for DELETE /mfa/totp without auth', async () => {
      await app.register(mfaRoutes, { mfaServerService: createMockMFAService() });
      await app.ready();

      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/mfa/totp',
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return 401 for admin routes without auth', async () => {
      await app.register(adminRoutes, {
        adminService: createMockAdminService(),
        authzClient: createMockAuthzClient(),
      });
      await app.ready();

      const routes = [
        { method: 'POST' as const, url: '/api/v1/admin/users' },
        { method: 'GET' as const, url: '/api/v1/admin/users' },
        { method: 'GET' as const, url: '/api/v1/admin/users/user-1' },
        { method: 'PATCH' as const, url: '/api/v1/admin/users/user-1' },
        { method: 'DELETE' as const, url: '/api/v1/admin/users/user-1' },
        { method: 'POST' as const, url: '/api/v1/admin/tenants' },
        { method: 'GET' as const, url: '/api/v1/admin/tenants/t-1' },
        { method: 'POST' as const, url: '/api/v1/admin/clients' },
        { method: 'GET' as const, url: '/api/v1/admin/clients' },
        { method: 'POST' as const, url: '/api/v1/admin/roles' },
        { method: 'GET' as const, url: '/api/v1/admin/roles' },
      ];

      for (const route of routes) {
        const response = await app.inject(route);
        expect(response.statusCode).toBe(401);
      }
    });
  });

  describe('admin routes require authorization', () => {
    let app: FastifyInstance;
    let authzClient: AuthzClient;

    beforeEach(async () => {
      app = Fastify({ logger: false });
      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', null);

      // Set authenticated user but without admin permissions
      app.addHook('preHandler', async (request) => {
        request.user = { sub: 'regular-user', scopes: ['openid'], tenantId: 'tenant-123' };
      });

      authzClient = createMockAuthzClient();
      registerErrorHandler(app);

      await app.register(adminRoutes, {
        adminService: createMockAdminService(),
        authzClient,
      });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 403 when user lacks admin permission for user creation', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: { email: 'new@test.com', password: 'TestP@ss1234!', displayName: 'New' },
      });

      expect(response.statusCode).toBe(403);
    });

    it('should return 403 when user lacks admin permission for tenant creation', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/tenants',
        payload: { name: 'New Tenant', slug: 'new-tenant' },
      });

      expect(response.statusCode).toBe(403);
    });

    it('should return 403 when user lacks permission to list users', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(response.statusCode).toBe(403);
    });
  });

  describe('malformed authorization header', () => {
    it('should reject non-Bearer schemes', async () => {
      const app = Fastify({ logger: false });
      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', null);
      registerErrorHandler(app);

      // Simulate authPlugin-like behavior
      app.addHook('preHandler', async (request) => {
        const header = request.headers.authorization;
        if (typeof header === 'string' && header.length > 0) {
          const [scheme, token] = header.split(' ');
          if (scheme?.toLowerCase() !== 'bearer' || token === undefined || token.length === 0) {
            throw new AuthenticationError(
              'Authorization header is malformed.',
              'AUTH_HEADER_INVALID',
            );
          }
        }
      });

      await app.register(authRoutes, { authService: createMockAuthService() });
      await app.ready();

      const malformedHeaders = [
        'Basic dXNlcjpwYXNz',
        'Bearer',
        'Bearer ',
        'token abc123',
        'bearer', // no token value
      ];

      for (const header of malformedHeaders) {
        const response = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/sign-in',
          headers: { authorization: header },
          payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
        });

        expect(response.statusCode).toBe(401);
      }

      await app.close();
    });
  });

  describe('tenant isolation', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = Fastify({ logger: false });
      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', null);
      app.decorateRequest('sessionId', null);
      registerErrorHandler(app);
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 401 when tenant context is missing for sign-in', async () => {
      await app.register(authRoutes, { authService: createMockAuthService() });
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return 401 when tenant context is missing for sign-up', async () => {
      await app.register(authRoutes, { authService: createMockAuthService() });
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: { email: 'new@example.com', password: 'StrongP@ss123!', displayName: 'New' },
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return 401 when tenant context is missing for token refresh', async () => {
      await app.register(authRoutes, { authService: createMockAuthService() });
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'some-token' },
      });

      expect(response.statusCode).toBe(401);
    });
  });
});

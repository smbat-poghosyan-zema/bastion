import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { registerErrorHandler } from '../../../src/middleware/error-handler.js';
import { authRoutes } from '../../../src/routes/auth.js';

import type { AuthService } from '../../../src/services/auth-service.js';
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
    requestPasswordReset: vi.fn().mockResolvedValue('reset-token'),
    resetPassword: vi.fn().mockResolvedValue(undefined),
    verifyEmail: vi.fn().mockResolvedValue(undefined),
    registerTenant: vi.fn().mockResolvedValue({
      tokens: { accessToken: 'at-jwt', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'rt-raw' },
      tenant: { id: 'tenant-new', name: 'Acme Corp', slug: 'acme-corp', plan: 'free' },
      user: { id: 'user-new', email: 'admin@acme.com', displayName: 'Admin', emailVerified: false },
    }),
  };
}

function createTestApp(
  authService: AuthService,
  tenantId: string | null = 'tenant-123',
): FastifyInstance {
  const app = Fastify({ logger: false });

  app.decorateRequest('user', null);
  app.decorateRequest('tenantId', tenantId);
  app.decorateRequest('sessionId', 'session-1');

  registerErrorHandler(app);

  return app;
}

describe('authRoutes', () => {
  let app: FastifyInstance;
  let authService: AuthService;

  beforeEach(async () => {
    authService = createMockAuthService();
    app = createTestApp(authService);
    await app.register(authRoutes, { authService });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('POST /api/v1/auth/sign-in', () => {
    it('should return 200 with tokens on valid sign-in', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.accessToken).toBe('at-jwt');
      expect(body.tokenType).toBe('Bearer');
    });

    it('should return 400 when email is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { password: 'ValidP@ss123!' },
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('POST /api/v1/auth/sign-up', () => {
    it('should return 201 with tokens on valid sign-up', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: { email: 'new@example.com', password: 'StrongP@ss123!', displayName: 'New User' },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.accessToken).toBe('at-jwt');
    });

    it('should return 400 when displayName is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: { email: 'new@example.com', password: 'StrongP@ss123!' },
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('should return 200 with new tokens', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'valid-refresh-token' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.accessToken).toBe('new-at-jwt');
      expect(body.refreshToken).toBe('new-rt-raw');
    });

    it('should return 400 when refreshToken is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: {},
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('POST /api/v1/auth/revoke', () => {
    it('should return 200 on successful revocation', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'some-token' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
    });

    it('should accept optional tokenTypeHint', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'some-token', tokenTypeHint: 'refresh_token' },
      });

      expect(response.statusCode).toBe(200);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('should return 200 on successful logout for authenticated user', async () => {
      // Create a separate app instance that sets user before registration
      const logoutApp = Fastify({ logger: false });
      logoutApp.decorateRequest('user', null);
      logoutApp.decorateRequest('tenantId', 'tenant-123');
      logoutApp.decorateRequest('sessionId', 'session-1');
      registerErrorHandler(logoutApp);

      logoutApp.addHook('preHandler', async (request) => {
        request.user = { sub: 'user-123', scopes: ['openid'] };
      });

      await logoutApp.register(authRoutes, { authService });
      await logoutApp.ready();

      const response = await logoutApp.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        payload: {},
      });

      expect(response.statusCode).toBe(200);
      await logoutApp.close();
    });

    it('should return 401 when user is not authenticated', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        payload: {},
      });

      expect(response.statusCode).toBe(401);
    });
  });

  describe('POST /api/v1/auth/password-reset/request', () => {
    it('should return 200 even for non-existent emails', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: { email: 'any@example.com' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.message).toContain('reset link');
    });

    it('should return 400 when email is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: {},
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('POST /api/v1/auth/password-reset/confirm', () => {
    it('should return 200 on successful password reset', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/confirm',
        payload: { token: 'reset-token', newPassword: 'NewStrongP@ss123!' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.message).toContain('reset successfully');
    });

    it('should return 400 when token is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/confirm',
        payload: { newPassword: 'NewStrongP@ss123!' },
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('POST /api/v1/auth/verify-email', () => {
    it('should return 200 on successful email verification', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-email',
        payload: { token: 'verify-token' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.message).toContain('verified successfully');
    });

    it('should return 400 when token is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-email',
        payload: {},
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('tenant context', () => {
    it('should return 401 when tenant context is missing', async () => {
      const noTenantApp = createTestApp(authService, null);
      await noTenantApp.register(authRoutes, { authService });
      await noTenantApp.ready();

      const response = await noTenantApp.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'pass' },
      });

      expect(response.statusCode).toBe(401);
      await noTenantApp.close();
    });
  });
});

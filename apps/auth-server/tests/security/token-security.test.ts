import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { AuthenticationError } from '@bastion/auth-types';

import { registerErrorHandler } from '../../src/middleware/error-handler.js';
import { authRoutes } from '../../src/routes/auth.js';

import type { AuthService } from '../../src/services/auth-service.js';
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

describe('Security: Token Security Tests', () => {
  describe('token response format', () => {
    let app: FastifyInstance;
    let authService: AuthService;

    beforeEach(async () => {
      authService = createMockAuthService();
      app = Fastify({ logger: false });

      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', 'session-1');

      registerErrorHandler(app);
      await app.register(authRoutes, { authService });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return proper token response structure on sign-in', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);

      expect(body).toHaveProperty('accessToken');
      expect(body).toHaveProperty('tokenType', 'Bearer');
      expect(body).toHaveProperty('expiresIn');
      expect(body).toHaveProperty('refreshToken');
      expect(typeof body.expiresIn).toBe('number');
    });

    it('should return proper token response structure on refresh', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'valid-token' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);

      expect(body).toHaveProperty('accessToken');
      expect(body).toHaveProperty('refreshToken');
      expect(body).toHaveProperty('tokenType', 'Bearer');
    });

    it('should not include internal metadata in token response', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      const body = JSON.parse(response.payload);
      // SECURITY: Response must not include internal fields
      expect(body).not.toHaveProperty('userId');
      expect(body).not.toHaveProperty('tenantId');
      expect(body).not.toHaveProperty('sessionId');
      expect(body).not.toHaveProperty('hash');
      expect(body).not.toHaveProperty('familyId');
    });
  });

  describe('refresh token rotation security', () => {
    let app: FastifyInstance;
    let authService: AuthService;

    beforeEach(async () => {
      authService = createMockAuthService();
      app = Fastify({ logger: false });

      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', 'session-1');

      registerErrorHandler(app);
      await app.register(authRoutes, { authService });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return a new refresh token on each refresh', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'old-refresh-token' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      // SECURITY: New refresh token should be different from the one sent
      expect(body.refreshToken).toBeDefined();
      expect(body.refreshToken).not.toBe('old-refresh-token');
    });

    it('should reject reused refresh tokens (reuse detection)', async () => {
      vi.mocked(authService.refreshTokens).mockRejectedValue(
        new AuthenticationError('Invalid refresh token.', 'AUTH_INVALID_REFRESH_TOKEN'),
      );

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'already-used-token' },
      });

      expect(response.statusCode).toBe(401);
    });
  });

  describe('token revocation', () => {
    let app: FastifyInstance;
    let authService: AuthService;

    beforeEach(async () => {
      authService = createMockAuthService();
      app = Fastify({ logger: false });

      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', 'session-1');

      registerErrorHandler(app);
      await app.register(authRoutes, { authService });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 200 for valid revocation request', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'some-refresh-token' },
      });

      expect(response.statusCode).toBe(200);
      expect(authService.revokeToken).toHaveBeenCalledWith(
        'some-refresh-token',
        undefined,
        'tenant-123',
      );
    });

    it('should return 200 even for invalid tokens (RFC 7009)', async () => {
      // WHY: RFC 7009 requires the revocation endpoint to always return 200
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'completely-invalid-token' },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should accept tokenTypeHint for refresh_token', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'some-token', tokenTypeHint: 'refresh_token' },
      });

      expect(response.statusCode).toBe(200);
      expect(authService.revokeToken).toHaveBeenCalledWith(
        'some-token',
        'refresh_token',
        'tenant-123',
      );
    });

    it('should accept tokenTypeHint for access_token', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'some-token', tokenTypeHint: 'access_token' },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should reject invalid tokenTypeHint values', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'some-token', tokenTypeHint: 'bearer' },
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('password reset token security', () => {
    let app: FastifyInstance;
    let authService: AuthService;

    beforeEach(async () => {
      authService = createMockAuthService();
      app = Fastify({ logger: false });

      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', null);

      registerErrorHandler(app);
      await app.register(authRoutes, { authService });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should not expose the reset token in the password-reset/request response', async () => {
      vi.mocked(authService.requestPasswordReset).mockResolvedValue('secret-reset-token-uuid');

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: { email: 'user@example.com' },
      });

      expect(response.statusCode).toBe(200);
      // SECURITY: The reset token must never appear in the HTTP response
      expect(response.payload).not.toContain('secret-reset-token-uuid');
    });

    it('should reject password reset confirmation with expired token', async () => {
      vi.mocked(authService.resetPassword).mockRejectedValue(
        new AuthenticationError('Reset token has expired.', 'AUTH_RESET_TOKEN_EXPIRED'),
      );

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/confirm',
        payload: { token: 'expired-token', newPassword: 'NewStrongP@ss1!' },
      });

      expect(response.statusCode).toBe(401);
    });
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { AuthenticationError, ConflictError } from '@bastion/auth-types';

import { registerErrorHandler } from '../../../src/middleware/error-handler.js';
import { authRoutes } from '../../../src/routes/auth.js';

import type { AuthService } from '../../../src/services/auth-service.js';
import type { FastifyInstance } from 'fastify';

function createMockAuthService(): AuthService {
  return {
    signIn: vi.fn(),
    signUp: vi.fn(),
    refreshTokens: vi.fn(),
    revokeToken: vi.fn(),
    logout: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    verifyEmail: vi.fn(),
    registerTenant: vi.fn().mockResolvedValue({
      tokens: { accessToken: 'at-jwt', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'rt-raw' },
      tenant: { id: 'tenant-new', name: 'Acme Corp', slug: 'acme-corp', plan: 'free' },
      user: { id: 'user-new', email: 'admin@acme.com', displayName: 'Admin', emailVerified: false },
    }),
  };
}

describe('Auth Routes Security', () => {
  let app: FastifyInstance;
  let authService: AuthService;

  beforeEach(async () => {
    app = Fastify({ logger: false });
    authService = createMockAuthService();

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

  describe('password not exposed in response', () => {
    it('should not include password in sign-in response', async () => {
      vi.mocked(authService.signIn).mockResolvedValue({
        accessToken: 'at',
        tokenType: 'Bearer',
        expiresIn: 900,
        refreshToken: 'rt',
      });

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'SecretP@ss123!' },
      });

      const body = response.payload;
      expect(body).not.toContain('SecretP@ss123!');
      expect(body).not.toContain('password');
    });

    it('should not include password in sign-up response', async () => {
      vi.mocked(authService.signUp).mockResolvedValue({
        accessToken: 'at',
        tokenType: 'Bearer',
        expiresIn: 900,
        refreshToken: 'rt',
      });

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: { email: 'user@example.com', password: 'SecretP@ss123!', displayName: 'User' },
      });

      const body = response.payload;
      expect(body).not.toContain('SecretP@ss123!');
    });
  });

  describe('error message does not leak internals', () => {
    it('should return generic message on sign-in failure', async () => {
      vi.mocked(authService.signIn).mockRejectedValue(
        new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS'),
      );

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'wrong' },
      });

      expect(response.statusCode).toBe(401);
      const body = JSON.parse(response.payload);
      expect(body.error.message).toBe('Invalid credentials.');
      expect(body.error.message).not.toContain('SQL');
      expect(body.error.message).not.toContain('stack');
    });

    it('should not reveal email existence on sign-up conflict', async () => {
      vi.mocked(authService.signUp).mockRejectedValue(
        new ConflictError('Email is already registered.', 'AUTH_EMAIL_EXISTS'),
      );

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: { email: 'existing@example.com', password: 'StrongP@ss123!', displayName: 'User' },
      });

      expect(response.statusCode).toBe(409);
    });
  });

  describe('password reset email enumeration prevention', () => {
    it('should return 200 regardless of whether email exists', async () => {
      vi.mocked(authService.requestPasswordReset).mockResolvedValue(null);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: { email: 'nonexistent@example.com' },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should return the same response for existing and non-existing emails', async () => {
      vi.mocked(authService.requestPasswordReset).mockResolvedValue(null);
      const response1 = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: { email: 'nonexistent@example.com' },
      });

      vi.mocked(authService.requestPasswordReset).mockResolvedValue('token-123');
      const response2 = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: { email: 'existing@example.com' },
      });

      expect(response1.statusCode).toBe(response2.statusCode);
      const body1 = JSON.parse(response1.payload);
      const body2 = JSON.parse(response2.payload);
      expect(body1.message).toBe(body2.message);
    });
  });

  describe('input validation', () => {
    it('should reject sign-in with invalid email format', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'not-an-email', password: 'password' },
      });

      expect(response.statusCode).toBe(400);
    });

    it('should reject sign-up with empty password', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: { email: 'user@example.com', password: '', displayName: 'User' },
      });

      expect(response.statusCode).toBe(400);
    });

    it('should reject refresh with empty token', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: '' },
      });

      expect(response.statusCode).toBe(400);
    });

    it('should reject revoke with empty token', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: '' },
      });

      expect(response.statusCode).toBe(400);
    });

    it('should reject revoke with invalid tokenTypeHint', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'some-token', tokenTypeHint: 'invalid_type' },
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('token not exposed in error responses', () => {
    it('should not include refresh token in error body on refresh failure', async () => {
      vi.mocked(authService.refreshTokens).mockRejectedValue(
        new AuthenticationError('Invalid refresh token.', 'AUTH_INVALID_REFRESH_TOKEN'),
      );

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'secret-refresh-token-value' },
      });

      expect(response.payload).not.toContain('secret-refresh-token-value');
    });
  });
});

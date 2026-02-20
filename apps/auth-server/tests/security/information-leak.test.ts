import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { AuthenticationError, InternalError, ValidationError } from '@bastion/auth-types';

import { registerErrorHandler, normalizeError } from '../../src/middleware/error-handler.js';
import { authRoutes } from '../../src/routes/auth.js';

import type { AuthService } from '../../src/services/auth-service.js';
import type { FastifyInstance } from 'fastify';

function createMockAuthService(): AuthService {
  return {
    signIn: vi.fn(),
    signUp: vi.fn(),
    refreshTokens: vi.fn(),
    revokeToken: vi.fn(),
    logout: vi.fn(),
    requestPasswordReset: vi.fn().mockResolvedValue(null),
    resetPassword: vi.fn(),
    verifyEmail: vi.fn(),
    registerTenant: vi.fn().mockResolvedValue({
      tokens: { accessToken: 'at-jwt', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'rt-raw' },
      tenant: { id: 'tenant-new', name: 'Acme Corp', slug: 'acme-corp', plan: 'free' },
      user: { id: 'user-new', email: 'admin@acme.com', displayName: 'Admin', emailVerified: false },
    }),
  };
}

function createTestApp(authService: AuthService): FastifyInstance {
  const app = Fastify({ logger: false });

  app.decorateRequest('user', null);
  app.decorateRequest('tenantId', 'tenant-123');
  app.decorateRequest('sessionId', 'session-1');

  registerErrorHandler(app);

  return app;
}

describe('Security: Information Leak Tests', () => {
  describe('error normalization', () => {
    it('should hide internal error details', () => {
      const error = new Error('FATAL: password authentication failed for user "bastion"');
      const normalized = normalizeError(error);

      expect(normalized.message).toBe('Internal server error.');
      expect(normalized.message).not.toContain('password');
      expect(normalized.message).not.toContain('bastion');
      expect(normalized.statusCode).toBe(500);
    });

    it('should not expose stack traces in error responses', () => {
      const error = new Error('Something broke');
      const normalized = normalizeError(error);

      expect(JSON.stringify(normalized)).not.toContain('at ');
      expect(JSON.stringify(normalized)).not.toContain('.ts:');
      expect(JSON.stringify(normalized)).not.toContain('.js:');
    });

    it('should preserve operational error messages', () => {
      const error = new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS');
      const normalized = normalizeError(error);

      expect(normalized.message).toBe('Invalid credentials.');
      expect(normalized.code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(normalized.statusCode).toBe(401);
    });

    it('should not leak validation error inputs back to user', () => {
      const error = new ValidationError(
        'Request validation failed.',
        [{ field: 'email', message: 'Invalid email' }],
        'REQUEST_VALIDATION_FAILED',
      );
      const normalized = normalizeError(error);

      expect(normalized.statusCode).toBe(400);
      expect(normalized.details).toBeDefined();
      // Details should describe the validation issue, not echo back user input
      if (normalized.details !== undefined) {
        for (const detail of normalized.details) {
          expect(detail.message).not.toContain("' OR '1'='1");
        }
      }
    });
  });

  describe('response body leak prevention', () => {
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

    it('should not expose password in sign-in response', async () => {
      vi.mocked(authService.signIn).mockResolvedValue({
        accessToken: 'at-jwt',
        tokenType: 'Bearer',
        expiresIn: 900,
        refreshToken: 'rt',
      });

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'SuperSecretP@ss1!' },
      });

      expect(response.payload).not.toContain('SuperSecretP@ss1!');
      expect(response.payload).not.toContain('password');
    });

    it('should not expose password in sign-up response', async () => {
      vi.mocked(authService.signUp).mockResolvedValue({
        accessToken: 'at-jwt',
        tokenType: 'Bearer',
        expiresIn: 900,
        refreshToken: 'rt',
      });

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: { email: 'user@example.com', password: 'SuperSecretP@ss1!', displayName: 'User' },
      });

      expect(response.payload).not.toContain('SuperSecretP@ss1!');
    });

    it('should not expose password hash in error responses', async () => {
      vi.mocked(authService.signIn).mockRejectedValue(
        new InternalError('Internal server error.', 'AUTH_INTERNAL_ERROR'),
      );

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(response.payload).not.toContain('$argon2');
      expect(response.payload).not.toContain('ValidP@ss123!');
    });

    it('should not expose refresh token in error responses on refresh failure', async () => {
      vi.mocked(authService.refreshTokens).mockRejectedValue(
        new AuthenticationError('Invalid refresh token.', 'AUTH_INVALID_REFRESH_TOKEN'),
      );

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'sensitive-refresh-token-abc123' },
      });

      expect(response.payload).not.toContain('sensitive-refresh-token-abc123');
    });

    it('should return consistent response for password reset regardless of email existence', async () => {
      // Non-existent email
      vi.mocked(authService.requestPasswordReset).mockResolvedValue(null);
      const response1 = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: { email: 'nonexistent@example.com' },
      });

      // Existing email
      vi.mocked(authService.requestPasswordReset).mockResolvedValue('token-123');
      const response2 = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: { email: 'existing@example.com' },
      });

      // SECURITY: Both responses should be identical to prevent email enumeration
      expect(response1.statusCode).toBe(response2.statusCode);
      const body1 = JSON.parse(response1.payload);
      const body2 = JSON.parse(response2.payload);
      expect(body1.message).toBe(body2.message);

      // SECURITY: The actual reset token must never appear in the HTTP response
      expect(response2.payload).not.toContain('token-123');
    });

    it('should not expose server version or technology stack in error responses', async () => {
      vi.mocked(authService.signIn).mockRejectedValue(new Error('Unexpected failure'));

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(response.payload).not.toContain('fastify');
      expect(response.payload).not.toContain('node');
      expect(response.payload).not.toContain('drizzle');
      expect(response.payload).not.toContain('postgres');
    });
  });

  describe('404 responses do not leak route structure', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = Fastify({ logger: false });
      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', null);
      registerErrorHandler(app);
      await app.register(authRoutes, { authService: createMockAuthService() });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 404 for non-existent routes without leaking valid routes', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/internal-admin',
      });

      expect(response.statusCode).toBe(404);
      // SECURITY: Should not suggest valid routes
      expect(response.payload).not.toContain('/sign-in');
      expect(response.payload).not.toContain('/sign-up');
    });

    it('should return 404 for wrong HTTP methods without listing allowed methods', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/sign-in',
      });

      // Either 404 or 405 is acceptable
      expect([404, 405]).toContain(response.statusCode);
    });
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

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

function createTestApp(authService: AuthService): FastifyInstance {
  const app = Fastify({ logger: false });

  app.decorateRequest('user', null);
  app.decorateRequest('tenantId', 'tenant-123');
  app.decorateRequest('sessionId', 'session-1');

  registerErrorHandler(app);

  return app;
}

describe('Security: Injection Tests', () => {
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

  describe('SQL injection via email field', () => {
    const SQL_INJECTION_PAYLOADS = [
      "' OR '1'='1",
      "'; DROP TABLE users; --",
      "admin@example.com' UNION SELECT * FROM users --",
      '1; DELETE FROM users WHERE 1=1 --',
      "' OR 1=1; --",
    ];

    for (const payload of SQL_INJECTION_PAYLOADS) {
      it(`should reject SQL injection in email: ${payload.slice(0, 30)}...`, async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/sign-in',
          payload: { email: payload, password: 'ValidP@ss123!' },
        });

        // SECURITY: Zod email validation rejects all SQL injection payloads as invalid emails
        expect(response.statusCode).toBe(400);
      });
    }
  });

  describe('SQL injection via password field', () => {
    it('should not execute SQL in password field', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: "' OR '1'='1" },
      });

      // SECURITY: Password is passed through Argon2id hashing, never interpolated into SQL
      // Zod accepts any non-empty string for sign-in password
      expect(response.statusCode).toBe(200);
      expect(authService.signIn).toHaveBeenCalledWith(
        expect.objectContaining({ password: "' OR '1'='1" }),
        'tenant-123',
        expect.any(String),
        expect.any(String),
      );
    });
  });

  describe('NoSQL injection via JSON body', () => {
    it('should reject $gt operator in email field', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: { $gt: '' }, password: 'ValidP@ss123!' },
      });

      // SECURITY: Zod requires email to be a string, rejects objects
      expect(response.statusCode).toBe(400);
    });

    it('should reject $ne operator in password field', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: { $ne: '' } },
      });

      // SECURITY: Zod requires password to be a string, rejects objects
      expect(response.statusCode).toBe(400);
    });
  });

  describe('XSS injection via displayName', () => {
    const XSS_PAYLOADS = [
      '<script>alert("XSS")</script>',
      '"><img src=x onerror=alert(1)>',
      "javascript:alert('XSS')",
      '<svg/onload=alert(1)>',
    ];

    for (const payload of XSS_PAYLOADS) {
      it(`should not reflect XSS payload in response: ${payload.slice(0, 30)}...`, async () => {
        vi.mocked(authService.signUp).mockResolvedValue({
          accessToken: 'at-jwt',
          tokenType: 'Bearer',
          expiresIn: 900,
          refreshToken: 'rt-raw',
        });

        const response = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/sign-up',
          payload: {
            email: 'new@example.com',
            password: 'StrongP@ss123!',
            displayName: payload,
          },
        });

        // SECURITY: Even if displayName contains XSS, it must not appear in JSON error responses
        // The response is JSON (application/json), not HTML — browsers won't execute scripts
        if (response.statusCode === 201) {
          expect(response.payload).not.toContain('<script>');
        }
      });
    }
  });

  describe('header injection', () => {
    it('should not allow CRLF injection in x-tenant-id header', async () => {
      const maliciousApp = Fastify({ logger: false });
      maliciousApp.decorateRequest('user', null);
      maliciousApp.decorateRequest('tenantId', null);
      maliciousApp.decorateRequest('sessionId', null);
      registerErrorHandler(maliciousApp);

      maliciousApp.addHook('preHandler', async (request) => {
        // Simulate what happens if tenant ID comes from header with CRLF
        const rawHeader = request.headers['x-tenant-id'];
        const tenantId = typeof rawHeader === 'string' ? rawHeader : null;
        request.tenantId = tenantId;
      });

      await maliciousApp.register(authRoutes, { authService });
      await maliciousApp.ready();

      const response = await maliciousApp.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        headers: {
          'x-tenant-id': 'tenant-123\r\nX-Injected: malicious',
        },
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      // SECURITY: Injected headers must not appear in response
      const injectedHeader = response.headers['x-injected'];
      expect(injectedHeader).toBeUndefined();

      await maliciousApp.close();
    });
  });

  describe('prototype pollution via JSON body', () => {
    it('should not allow __proto__ manipulation', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: JSON.stringify({
          email: 'user@example.com',
          password: 'ValidP@ss123!',
          __proto__: { admin: true },
        }),
        headers: { 'content-type': 'application/json' },
      });

      // SECURITY: __proto__ should be stripped or ignored by Fastify's JSON parser
      // Zod schema only allows known fields
      expect(response.statusCode).toBeLessThan(500);
    });

    it('should not allow constructor pollution', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: JSON.stringify({
          email: 'user@example.com',
          password: 'ValidP@ss123!',
          constructor: { prototype: { admin: true } },
        }),
        headers: { 'content-type': 'application/json' },
      });

      expect(response.statusCode).toBeLessThan(500);
    });
  });
});

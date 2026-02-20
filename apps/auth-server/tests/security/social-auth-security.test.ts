import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { registerErrorHandler } from '../../src/middleware/error-handler.js';
import { socialAuthRoutes } from '../../src/routes/social-auth.js';

import type { SocialAuthService } from '../../src/services/social-auth-service.js';
import type { FastifyInstance } from 'fastify';

function createMockSocialAuthService(): SocialAuthService {
  return {
    initiateAuthorize: vi.fn().mockResolvedValue('https://accounts.google.com/o/oauth2/auth?state=abc'),
    handleCallback: vi
      .fn()
      .mockResolvedValue('http://localhost:5173/auth/social/complete?ticket=ticket-123'),
    exchangeTicket: vi.fn().mockResolvedValue({
      accessToken: 'at-jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'rt-raw',
    }),
    listLinkedAccounts: vi.fn().mockResolvedValue([]),
    unlinkAccount: vi.fn().mockResolvedValue(undefined),
  };
}

function createTestApp(
  socialAuthService: SocialAuthService,
  tenantId: string | null = 'tenant-123',
): FastifyInstance {
  const app = Fastify({ logger: false });
  app.decorateRequest('user', null);
  app.decorateRequest('tenantId', tenantId);
  app.decorateRequest('sessionId', null);
  registerErrorHandler(app);
  return app;
}

describe('Social Auth Security', () => {
  let app: FastifyInstance;
  let socialAuthService: SocialAuthService;

  beforeEach(async () => {
    socialAuthService = createMockSocialAuthService();
    app = createTestApp(socialAuthService);
    await app.register(socialAuthRoutes, { socialAuthService });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('state replay protection', () => {
    it('should reject callback with empty state', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/social/callback?code=auth-code&state=',
      });
      expect(response.statusCode).toBe(400);
    });

    it('should reject callback with empty code', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/social/callback?code=&state=valid-state',
      });
      expect(response.statusCode).toBe(400);
    });
  });

  describe('ticket security', () => {
    it('should reject empty ticket', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/exchange-ticket',
        payload: { ticket: '' },
      });
      expect(response.statusCode).toBe(400);
    });

    it('should not expose tokens in error responses', async () => {
      const { AuthenticationError } = await import('@bastion/auth-types');
      vi.mocked(socialAuthService.exchangeTicket).mockRejectedValue(
        new AuthenticationError('Invalid or expired social auth ticket.', 'AUTH_INVALID_SOCIAL_TICKET'),
      );

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/exchange-ticket',
        payload: { ticket: 'invalid-ticket' },
      });

      const body = JSON.parse(response.body);
      expect(body.error).toBeDefined();
      expect(response.body).not.toContain('accessToken');
      expect(response.body).not.toContain('refreshToken');
    });
  });

  describe('provider validation', () => {
    it('should reject unsupported provider', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/authorize',
        payload: { provider: 'facebook' },
      });
      expect(response.statusCode).toBe(400);
    });

    it('should reject empty provider', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/authorize',
        payload: { provider: '' },
      });
      expect(response.statusCode).toBe(400);
    });

    it('should reject missing provider', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/authorize',
        payload: {},
      });
      expect(response.statusCode).toBe(400);
    });
  });

  describe('tenant isolation', () => {
    it('should require tenant context for authorize', async () => {
      await app.close();
      socialAuthService = createMockSocialAuthService();
      app = createTestApp(socialAuthService, null);
      await app.register(socialAuthRoutes, { socialAuthService });
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/authorize',
        payload: { provider: 'google' },
      });

      expect(response.statusCode).toBe(401);
    });
  });

  describe('authenticated endpoint protection', () => {
    it('should require authentication for listing accounts', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/social/accounts',
      });
      expect(response.statusCode).toBe(401);
    });

    it('should require authentication for unlinking accounts', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/auth/social/accounts/fi-001',
      });
      expect(response.statusCode).toBe(401);
    });
  });
});

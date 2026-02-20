import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { registerErrorHandler } from '../../../src/middleware/error-handler.js';
import { socialAuthRoutes } from '../../../src/routes/social-auth.js';

import type { SocialAuthService } from '../../../src/services/social-auth-service.js';
import type { FastifyInstance } from 'fastify';

function createMockSocialAuthService(): SocialAuthService {
  return {
    initiateAuthorize: vi
      .fn()
      .mockResolvedValue('https://accounts.google.com/o/oauth2/auth?state=abc'),
    handleCallback: vi
      .fn()
      .mockResolvedValue('http://localhost:5173/auth/social/complete?ticket=ticket-123'),
    exchangeTicket: vi.fn().mockResolvedValue({
      accessToken: 'at-jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'rt-raw',
    }),
    listLinkedAccounts: vi.fn().mockResolvedValue([
      {
        id: 'fi-001',
        provider: 'google',
        providerEmail: 'user@example.com',
        createdAt: new Date('2024-01-01'),
        lastUsedAt: null,
      },
    ]),
    unlinkAccount: vi.fn().mockResolvedValue(undefined),
  };
}

function createTestApp(
  socialAuthService: SocialAuthService,
  tenantId: string | null = 'tenant-123',
  user: { sub: string; scopes: string[]; tenantId: string } | null = null,
): FastifyInstance {
  const app = Fastify({ logger: false });

  app.decorateRequest('user', null);
  app.decorateRequest('tenantId', tenantId);
  app.decorateRequest('sessionId', 'session-1');

  // WHY: Simulate auth plugin populating request.user for authenticated routes
  if (user !== null) {
    app.addHook('preHandler', async (request) => {
      request.user = user;
    });
  }

  registerErrorHandler(app);

  return app;
}

describe('socialAuthRoutes', () => {
  let app: FastifyInstance;
  let socialAuthService: SocialAuthService;

  describe('POST /api/v1/auth/social/authorize', () => {
    beforeEach(async () => {
      socialAuthService = createMockSocialAuthService();
      app = createTestApp(socialAuthService);
      await app.register(socialAuthRoutes, { socialAuthService });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 200 with redirectUrl on valid request', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/authorize',
        payload: { provider: 'google' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.redirectUrl).toBe('https://accounts.google.com/o/oauth2/auth?state=abc');
    });

    it('should call initiateAuthorize with correct parameters', async () => {
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/authorize',
        payload: { provider: 'google' },
      });

      expect(socialAuthService.initiateAuthorize).toHaveBeenCalledWith(
        { provider: 'google' },
        'tenant-123',
        expect.any(String),
        expect.any(String),
      );
    });

    it('should return 400 for invalid provider', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/authorize',
        payload: { provider: 'invalid-provider' },
      });

      expect(response.statusCode).toBe(400);
    });

    it('should return error when tenant ID is missing', async () => {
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

  describe('GET /api/v1/auth/social/callback', () => {
    beforeEach(async () => {
      socialAuthService = createMockSocialAuthService();
      app = createTestApp(socialAuthService);
      await app.register(socialAuthRoutes, { socialAuthService });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should redirect to UI with ticket on valid callback', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/social/callback?code=auth-code-123&state=state-abc',
      });

      expect(response.statusCode).toBe(302);
      expect(response.headers['location']).toBe(
        'http://localhost:5173/auth/social/complete?ticket=ticket-123',
      );
    });

    it('should call handleCallback with correct parameters', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/auth/social/callback?code=auth-code-123&state=state-abc',
      });

      expect(socialAuthService.handleCallback).toHaveBeenCalledWith(
        'auth-code-123',
        'state-abc',
        expect.stringContaining('/api/v1/auth/social/callback'),
      );
    });

    it('should return 400 when code is missing', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/social/callback?state=state-abc',
      });

      expect(response.statusCode).toBe(400);
    });

    it('should return 400 when state is missing', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/social/callback?code=auth-code-123',
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('POST /api/v1/auth/social/exchange-ticket', () => {
    beforeEach(async () => {
      socialAuthService = createMockSocialAuthService();
      app = createTestApp(socialAuthService);
      await app.register(socialAuthRoutes, { socialAuthService });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 200 with tokens on valid ticket', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/exchange-ticket',
        payload: { ticket: 'valid-ticket-123' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.accessToken).toBe('at-jwt');
      expect(body.tokenType).toBe('Bearer');
      expect(body.refreshToken).toBe('rt-raw');
    });

    it('should return 400 when ticket is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/social/exchange-ticket',
        payload: {},
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('GET /api/v1/auth/social/accounts', () => {
    beforeEach(async () => {
      socialAuthService = createMockSocialAuthService();
      const authenticatedUser = { sub: 'user-456', scopes: ['openid'], tenantId: 'tenant-123' };
      app = createTestApp(socialAuthService, 'tenant-123', authenticatedUser);
      await app.register(socialAuthRoutes, { socialAuthService });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 200 with linked accounts', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/social/accounts',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.accounts).toHaveLength(1);
      expect(body.accounts[0].provider).toBe('google');
    });

    it('should return 401 when not authenticated', async () => {
      await app.close();
      socialAuthService = createMockSocialAuthService();
      app = createTestApp(socialAuthService);
      await app.register(socialAuthRoutes, { socialAuthService });
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/social/accounts',
      });

      expect(response.statusCode).toBe(401);
    });
  });

  describe('DELETE /api/v1/auth/social/accounts/:id', () => {
    beforeEach(async () => {
      socialAuthService = createMockSocialAuthService();
      const authenticatedUser = { sub: 'user-456', scopes: ['openid'], tenantId: 'tenant-123' };
      app = createTestApp(socialAuthService, 'tenant-123', authenticatedUser);
      await app.register(socialAuthRoutes, { socialAuthService });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 200 with success on valid unlink', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/auth/social/accounts/fi-001',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
    });

    it('should call unlinkAccount with correct parameters', async () => {
      await app.inject({
        method: 'DELETE',
        url: '/api/v1/auth/social/accounts/fi-001',
      });

      expect(socialAuthService.unlinkAccount).toHaveBeenCalledWith('user-456', 'fi-001');
    });

    it('should return 401 when not authenticated', async () => {
      await app.close();
      socialAuthService = createMockSocialAuthService();
      app = createTestApp(socialAuthService);
      await app.register(socialAuthRoutes, { socialAuthService });
      await app.ready();

      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/auth/social/accounts/fi-001',
      });

      expect(response.statusCode).toBe(401);
    });
  });
});

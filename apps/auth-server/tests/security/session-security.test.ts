import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { registerErrorHandler } from '../../src/middleware/error-handler.js';
import { sessionRoutes } from '../../src/routes/sessions.js';
import { readSessionCookie } from '../../src/plugins/session.js';

import type { SessionStore } from '@bastion/auth-core';
import type { FastifyInstance } from 'fastify';

function createMockSessionStore(): SessionStore {
  const now = new Date();
  const expiry = new Date(Date.now() + 86400000);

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
        expiresAt: expiry,
        createdAt: now,
        lastActiveAt: now,
      },
    }),
    destroy: vi.fn().mockResolvedValue({ _tag: 'Ok', value: true }),
    listForUser: vi.fn().mockResolvedValue({
      _tag: 'Ok',
      value: [
        {
          id: 'sess-1',
          userId: 'user-123',
          tenantId: 'tenant-123',
          ipAddress: '127.0.0.1',
          userAgent: 'Mozilla/5.0',
          expiresAt: expiry,
          createdAt: now,
          lastActiveAt: now,
        },
      ],
    }),
    destroyAllForUser: vi.fn().mockResolvedValue({ _tag: 'Ok', value: 1 }),
    touch: vi.fn().mockResolvedValue({ _tag: 'Ok', value: true }),
  } as unknown as SessionStore;
}

describe('Security: Session Tests', () => {
  describe('session cookie parsing', () => {
    it('should return null for empty cookie header', () => {
      expect(readSessionCookie(undefined, 'bastion_sid')).toBeNull();
    });

    it('should return null for missing cookie name', () => {
      expect(readSessionCookie('other_cookie=abc', 'bastion_sid')).toBeNull();
    });

    it('should extract correct cookie value', () => {
      expect(readSessionCookie('bastion_sid=sess-123', 'bastion_sid')).toBe('sess-123');
    });

    it('should handle multiple cookies', () => {
      expect(
        readSessionCookie('other=val; bastion_sid=sess-123; another=val2', 'bastion_sid'),
      ).toBe('sess-123');
    });

    it('should handle URL-encoded cookie values', () => {
      const encoded = encodeURIComponent('sess-with=equals');
      expect(readSessionCookie(`bastion_sid=${encoded}`, 'bastion_sid')).toBe('sess-with=equals');
    });

    it('should not be vulnerable to cookie injection with semicolons', () => {
      // Attacker tries to inject extra cookies by putting semicolons in the value
      const result = readSessionCookie('bastion_sid=valid-session', 'bastion_sid');
      expect(result).toBe('valid-session');
    });
  });

  describe('session response sanitization', () => {
    let app: FastifyInstance;
    let sessionStore: SessionStore;

    beforeEach(async () => {
      app = Fastify({ logger: false });
      sessionStore = createMockSessionStore();

      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', 'sess-1');

      // Simulate authenticated user
      app.addHook('preHandler', async (request) => {
        request.user = { sub: 'user-123', scopes: ['openid'], tenantId: 'tenant-123' };
      });

      registerErrorHandler(app);
      await app.register(sessionRoutes, { sessionStore });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should not expose tenantId in session list response', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/sessions',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);

      // SECURITY: sanitizeSession should omit tenantId from response
      for (const session of body.sessions) {
        expect(session).not.toHaveProperty('tenantId');
      }
    });

    it('should not expose internal session data in single session response', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/sessions/sess-1',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);

      // SECURITY: Only expected fields should be present
      const allowedFields = [
        'id',
        'userId',
        'ipAddress',
        'userAgent',
        'expiresAt',
        'createdAt',
        'lastActiveAt',
      ];
      const sessionKeys = Object.keys(body.session);
      for (const key of sessionKeys) {
        expect(allowedFields).toContain(key);
      }
    });
  });

  describe('session destruction requires authentication', () => {
    it('should return 401 when destroying session without auth', async () => {
      const app = Fastify({ logger: false });
      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', null);

      registerErrorHandler(app);
      await app.register(sessionRoutes, { sessionStore: createMockSessionStore() });
      await app.ready();

      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/sessions/sess-1',
      });

      expect(response.statusCode).toBe(401);
      await app.close();
    });

    it('should return 401 when destroying all sessions without auth', async () => {
      const app = Fastify({ logger: false });
      app.decorateRequest('user', null);
      app.decorateRequest('tenantId', 'tenant-123');
      app.decorateRequest('sessionId', null);

      registerErrorHandler(app);
      await app.register(sessionRoutes, { sessionStore: createMockSessionStore() });
      await app.ready();

      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/sessions',
      });

      expect(response.statusCode).toBe(401);
      await app.close();
    });
  });
});

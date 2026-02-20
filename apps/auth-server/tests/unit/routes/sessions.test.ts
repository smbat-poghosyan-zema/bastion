import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { sessionRoutes } from '../../../src/routes/sessions.js';

import type { SessionStore } from '@bastion/auth-core';
import type { FastifyInstance } from 'fastify';

const USER_ID = 'user-123';
const TENANT_ID = 'tenant-456';
const SESSION_ID = 'session-789';

function mockSession(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    userId: USER_ID,
    tenantId: TENANT_ID,
    ipAddress: '127.0.0.1',
    userAgent: 'TestAgent/1.0',
    expiresAt: new Date('2030-01-01T00:00:00Z'),
    createdAt: new Date('2024-01-01T00:00:00Z'),
    lastActiveAt: new Date('2024-01-02T00:00:00Z'),
    ...overrides,
  };
}

function createMockSessionStore(): SessionStore {
  return {
    create: vi.fn(),
    get: vi.fn().mockResolvedValue({ _tag: 'Ok', value: mockSession() }),
    touch: vi.fn(),
    destroy: vi.fn().mockResolvedValue({ _tag: 'Ok', value: true }),
    destroyAllForUser: vi.fn().mockResolvedValue({ _tag: 'Ok', value: 3 }),
    listForUser: vi.fn().mockResolvedValue({ _tag: 'Ok', value: [mockSession()] }),
  };
}

describe('sessionRoutes', () => {
  let app: FastifyInstance;
  let sessionStore: SessionStore;

  beforeEach(async () => {
    app = Fastify({ logger: false });
    sessionStore = createMockSessionStore();

    app.decorateRequest('user', null);
    app.decorateRequest('tenantId', TENANT_ID);
    app.decorateRequest('sessionId', SESSION_ID);

    // Set authenticated user before all route handlers
    app.addHook('preHandler', async (request) => {
      request.user = { sub: USER_ID, scopes: ['openid'] };
    });

    await app.register(sessionRoutes, { sessionStore });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET /api/v1/sessions', () => {
    it('should return list of sessions for authenticated user', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/sessions',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.sessions).toHaveLength(1);
      expect(body.sessions[0].id).toBe(SESSION_ID);
      expect(body.sessions[0].userId).toBe(USER_ID);
    });

    it('should throw when session store returns error', async () => {
      vi.mocked(sessionStore.listForUser).mockResolvedValue({
        _tag: 'Err',
        error: {
          message: 'Store error',
          code: 'SESSION_LIST_FAILED',
          statusCode: 500,
          isOperational: false,
          name: 'InternalError',
        } as never,
      });

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/sessions',
      });

      expect(response.statusCode).toBe(500);
    });
  });

  describe('GET /api/v1/sessions/:sessionId', () => {
    it('should return a specific session', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/sessions/${SESSION_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.session.id).toBe(SESSION_ID);
    });

    it('should return 404 when session is not found', async () => {
      vi.mocked(sessionStore.get).mockResolvedValue({
        _tag: 'Err',
        error: {
          message: 'Session not found',
          code: 'SESSION_NOT_FOUND',
          statusCode: 404,
          isOperational: true,
          name: 'NotFoundError',
        } as never,
      });

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/sessions/nonexistent',
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('DELETE /api/v1/sessions/:sessionId', () => {
    it('should destroy a specific session', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/v1/sessions/${SESSION_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(sessionStore.destroy).toHaveBeenCalledWith(SESSION_ID);
    });

    it('should return 404 when destroying nonexistent session', async () => {
      vi.mocked(sessionStore.destroy).mockResolvedValue({
        _tag: 'Err',
        error: {
          message: 'Session not found',
          code: 'SESSION_NOT_FOUND',
          statusCode: 404,
          isOperational: true,
          name: 'NotFoundError',
        } as never,
      });

      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/sessions/nonexistent',
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('DELETE /api/v1/sessions', () => {
    it('should destroy all sessions for user', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/sessions',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.destroyed).toBe(3);
      expect(sessionStore.destroyAllForUser).toHaveBeenCalledWith(USER_ID, TENANT_ID);
    });
  });

  describe('authentication', () => {
    it('should return 401 when user is not authenticated', async () => {
      const unauthApp = Fastify({ logger: false });
      unauthApp.decorateRequest('user', null);
      unauthApp.decorateRequest('tenantId', TENANT_ID);
      unauthApp.decorateRequest('sessionId', null);
      await unauthApp.register(sessionRoutes, { sessionStore });
      await unauthApp.ready();

      const response = await unauthApp.inject({
        method: 'GET',
        url: '/api/v1/sessions',
      });

      expect(response.statusCode).toBe(401);
      await unauthApp.close();
    });
  });
});

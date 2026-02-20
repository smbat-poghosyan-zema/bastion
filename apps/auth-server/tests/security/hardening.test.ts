import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Fastify from 'fastify';

import { bodyLimitPlugin } from '../../src/middleware/body-limit.js';
import { csrfProtectionPlugin } from '../../src/middleware/csrf-protection.js';
import { urlSanitizationPlugin } from '../../src/middleware/url-sanitization.js';
import { responseSanitizationPlugin } from '../../src/middleware/response-sanitization.js';
import { registerErrorHandler } from '../../src/middleware/error-handler.js';

import type { FastifyInstance } from 'fastify';

describe('Security: Hardening Tests', () => {
  describe('body limit plugin', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = Fastify({ logger: false });
      registerErrorHandler(app);
    });

    afterEach(async () => {
      await app.close();
    });

    it('should reject requests exceeding body limit', async () => {
      await app.register(bodyLimitPlugin, { limit: 100 });
      app.post('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/test',
        headers: { 'content-length': '200', 'content-type': 'application/json' },
        payload: JSON.stringify({ data: 'x'.repeat(200) }),
      });

      expect(response.statusCode).toBe(413);
      const body = JSON.parse(response.payload);
      expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('should allow requests within body limit', async () => {
      await app.register(bodyLimitPlugin, { limit: 1000 });
      app.post('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/test',
        payload: { data: 'small' },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should allow requests without content-length header', async () => {
      await app.register(bodyLimitPlugin, { limit: 100 });
      app.get('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/test',
      });

      expect(response.statusCode).toBe(200);
    });
  });

  describe('CSRF protection plugin', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = Fastify({ logger: false });
      registerErrorHandler(app);
      // WHY: CSRF check uses request.sessionId (set by session plugin) to decide
      // if a request is session-authenticated. Simulate that here for tests.
      app.decorateRequest('sessionId', null);
      app.addHook('onRequest', (request, _reply, done) => {
        const cookie = request.headers.cookie;
        if (typeof cookie === 'string' && cookie.includes('bastion_sid=')) {
          const match = cookie.match(/bastion_sid=([^;]+)/);
          request.sessionId = match?.[1] ?? null;
        }
        done();
      });
    });

    afterEach(async () => {
      await app.close();
    });

    it('should reject POST with cookie but no CSRF header', async () => {
      await app.register(csrfProtectionPlugin);
      app.post('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/test',
        headers: { cookie: 'bastion_sid=sess-123' },
        payload: { data: 'test' },
      });

      expect(response.statusCode).toBe(403);
      const body = JSON.parse(response.payload);
      expect(body.error.code).toBe('CSRF_TOKEN_MISSING');
    });

    it('should allow POST with cookie and CSRF header', async () => {
      await app.register(csrfProtectionPlugin);
      app.post('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/test',
        headers: {
          cookie: 'bastion_sid=sess-123',
          'x-bastion-csrf': '1',
        },
        payload: { data: 'test' },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should allow POST with Bearer token (no CSRF needed)', async () => {
      await app.register(csrfProtectionPlugin);
      app.post('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/test',
        headers: {
          cookie: 'bastion_sid=sess-123',
          authorization: 'Bearer some-jwt-token',
        },
        payload: { data: 'test' },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should allow GET requests without CSRF header', async () => {
      await app.register(csrfProtectionPlugin);
      app.get('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/test',
        headers: { cookie: 'bastion_sid=sess-123' },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should allow POST without cookies (no CSRF needed)', async () => {
      await app.register(csrfProtectionPlugin);
      app.post('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/test',
        payload: { data: 'test' },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should reject DELETE with cookie but no CSRF header', async () => {
      await app.register(csrfProtectionPlugin);
      app.delete('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'DELETE',
        url: '/test',
        headers: { cookie: 'bastion_sid=sess-123' },
      });

      expect(response.statusCode).toBe(403);
    });

    it('should reject PATCH with cookie but no CSRF header', async () => {
      await app.register(csrfProtectionPlugin);
      app.patch('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'PATCH',
        url: '/test',
        headers: { cookie: 'bastion_sid=sess-123' },
        payload: { data: 'test' },
      });

      expect(response.statusCode).toBe(403);
    });

    it('should be disableable via options', async () => {
      await app.register(csrfProtectionPlugin, { enabled: false });
      app.post('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'POST',
        url: '/test',
        headers: { cookie: 'bastion_sid=sess-123' },
        payload: { data: 'test' },
      });

      expect(response.statusCode).toBe(200);
    });
  });

  describe('URL sanitization plugin', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = Fastify({ logger: false });
      registerErrorHandler(app);
      await app.register(urlSanitizationPlugin);
    });

    afterEach(async () => {
      await app.close();
    });

    it('should reject path traversal attempts in query parameters', async () => {
      app.get('/api/files', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/api/files?path=../../../etc/passwd',
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error.code).toBe('INVALID_URL');
    });

    it('should reject URL-encoded path traversal in query parameters', async () => {
      app.get('/api/files', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/api/files?path=%2e%2e/%2e%2e/etc/passwd',
      });

      expect(response.statusCode).toBe(400);
    });

    it('should reject null byte injection', async () => {
      app.get('/api/files', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/api/files/test%00.json',
      });

      expect(response.statusCode).toBe(400);
    });

    it('should allow normal URLs', async () => {
      app.get('/api/v1/auth/sign-in', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/sign-in',
      });

      expect(response.statusCode).toBe(200);
    });
  });

  describe('response sanitization plugin', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = Fastify({ logger: false });
      registerErrorHandler(app);
      await app.register(responseSanitizationPlugin);
    });

    afterEach(async () => {
      await app.close();
    });

    it('should set cache-control to no-store on responses', async () => {
      app.get('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/test',
      });

      expect(response.headers['cache-control']).toContain('no-store');
    });

    it('should set pragma no-cache header', async () => {
      app.get('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/test',
      });

      expect(response.headers['pragma']).toBe('no-cache');
    });

    it('should remove x-powered-by header', async () => {
      app.get('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({
        method: 'GET',
        url: '/test',
      });

      expect(response.headers['x-powered-by']).toBeUndefined();
    });
  });
});

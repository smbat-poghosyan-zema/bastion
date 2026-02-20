import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { createTestConfig } from '../helpers/config.js';
import { createPluginTestApp } from '../helpers/app.js';
import { rateLimitPlugin } from '../../src/plugins/rate-limit.js';
import { registerErrorHandler } from '../../src/middleware/error-handler.js';

import type { FastifyInstance } from 'fastify';

describe('Security: Rate Limit Tests', () => {
  let app: FastifyInstance;

  afterEach(async () => {
    if (app !== undefined) {
      await app.close();
    }
  });

  describe('global rate limiting', () => {
    it('should return 429 after exceeding rate limit', async () => {
      const config = createTestConfig();
      app = createPluginTestApp({
        ...config,
        rateLimit: { globalMax: 3, globalWindow: '1 minute' },
      });

      registerErrorHandler(app);
      await app.register(rateLimitPlugin);

      app.get('/test', async () => ({ ok: true }));
      await app.ready();

      // Send requests up to the limit
      for (let i = 0; i < 3; i++) {
        const response = await app.inject({ method: 'GET', url: '/test' });
        expect(response.statusCode).toBe(200);
      }

      // Next request should be rate limited
      const blocked = await app.inject({ method: 'GET', url: '/test' });
      expect(blocked.statusCode).toBe(429);
    });

    it('should include retry-after header on rate-limited response', async () => {
      const config = createTestConfig();
      app = createPluginTestApp({
        ...config,
        rateLimit: { globalMax: 1, globalWindow: '1 minute' },
      });

      registerErrorHandler(app);
      await app.register(rateLimitPlugin);

      app.get('/test', async () => ({ ok: true }));
      await app.ready();

      await app.inject({ method: 'GET', url: '/test' });
      const blocked = await app.inject({ method: 'GET', url: '/test' });

      expect(blocked.statusCode).toBe(429);
      expect(blocked.headers['retry-after']).toBeDefined();
    });

    it('should include rate limit headers in responses', async () => {
      const config = createTestConfig();
      app = createPluginTestApp({
        ...config,
        rateLimit: { globalMax: 10, globalWindow: '1 minute' },
      });

      registerErrorHandler(app);
      await app.register(rateLimitPlugin);

      app.get('/test', async () => ({ ok: true }));
      await app.ready();

      const response = await app.inject({ method: 'GET', url: '/test' });

      expect(response.statusCode).toBe(200);
      expect(response.headers['x-ratelimit-limit']).toBeDefined();
      expect(response.headers['x-ratelimit-remaining']).toBeDefined();
    });
  });

  describe('rate limit per IP', () => {
    it('should track rate limits independently per IP address', async () => {
      const config = createTestConfig();
      app = createPluginTestApp({
        ...config,
        rateLimit: { globalMax: 2, globalWindow: '1 minute' },
      });

      registerErrorHandler(app);
      await app.register(rateLimitPlugin);

      app.get('/test', async () => ({ ok: true }));
      await app.ready();

      // Exhaust limit from IP1
      for (let i = 0; i < 2; i++) {
        await app.inject({
          method: 'GET',
          url: '/test',
          remoteAddress: '10.0.0.1',
        });
      }

      // IP1 should be blocked
      const blocked = await app.inject({
        method: 'GET',
        url: '/test',
        remoteAddress: '10.0.0.1',
      });
      expect(blocked.statusCode).toBe(429);

      // IP2 should still be allowed
      const allowed = await app.inject({
        method: 'GET',
        url: '/test',
        remoteAddress: '10.0.0.2',
      });
      expect(allowed.statusCode).toBe(200);
    });
  });
});

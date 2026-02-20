import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/server.js';
import { createTestConfig } from '../helpers/config.js';

import type { FastifyInstance } from 'fastify';

describe('health integration', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await createApp({
      config: createTestConfig(),
      enableInfrastructurePlugins: false,
      logger: false,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('should return liveness and readiness payloads', async () => {
    const liveness = await app.inject({ method: 'GET', url: '/health' });
    const readiness = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(liveness.statusCode).toBe(200);
    expect(readiness.statusCode).toBe(200);
    expect(liveness.json().status).toBe('ok');
    expect(readiness.json().status).toBe('ready');
  });

  it('should return not-ready when critical readiness check fails', async () => {
    app.addReadinessCheck({
      name: 'custom-critical',
      critical: true,
      check: async () => {
        throw new Error('failed');
      },
    });

    const readiness = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(readiness.statusCode).toBe(503);
    expect(readiness.json().status).toBe('not-ready');
  });
});

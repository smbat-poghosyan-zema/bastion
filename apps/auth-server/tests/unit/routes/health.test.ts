import { describe, expect, it } from 'vitest';

import { healthRoutes } from '../../../src/routes/health.js';
import { createPluginTestApp } from '../../helpers/app.js';

describe('healthRoutes', () => {
  it('should return liveness payload from /health', async () => {
    const app = createPluginTestApp();

    await app.register(healthRoutes);

    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json().status).toBe('ok');
    expect(response.json().timestamp).toBeDefined();
    expect(response.json().uptime).toBeGreaterThanOrEqual(0);

    await app.close();
  });

  it('should return 200 from /health/ready when checks pass', async () => {
    const app = createPluginTestApp();

    app.addReadinessCheck({
      name: 'database',
      critical: true,
      check: async () => undefined,
    });

    await app.register(healthRoutes);

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json().status).toBe('ready');
    expect(response.json().components).toEqual([
      {
        name: 'database',
        status: 'ok',
        critical: true,
      },
    ]);

    await app.close();
  });

  it('should return 503 from /health/ready when critical checks fail', async () => {
    const app = createPluginTestApp();

    app.addReadinessCheck({
      name: 'database',
      critical: true,
      check: async () => {
        throw new Error('db down');
      },
    });
    app.addReadinessCheck({
      name: 'openfga',
      critical: false,
      check: async () => {
        throw new Error('openfga down');
      },
    });

    await app.register(healthRoutes);

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json().status).toBe('not-ready');
    expect(response.json().components).toEqual([
      {
        name: 'database',
        status: 'failed',
        critical: true,
      },
      {
        name: 'openfga',
        status: 'failed',
        critical: false,
      },
    ]);

    await app.close();
  });

  it('should default critical flag to true when readiness check omits it', async () => {
    const app = createPluginTestApp();

    app.addReadinessCheck({
      name: 'implicit-critical',
      check: async () => undefined,
    });

    await app.register(healthRoutes);

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json().components).toEqual([
      {
        name: 'implicit-critical',
        status: 'ok',
        critical: true,
      },
    ]);

    await app.close();
  });
});

import { describe, expect, it } from 'vitest';

import {
  buildRequestEndLog,
  buildRequestStartLog,
  registerRequestLogger,
} from '../../../src/middleware/request-logger.js';
import { tenantPlugin } from '../../../src/plugins/tenant.js';
import { createPluginTestApp } from '../../helpers/app.js';

describe('request-logger', () => {
  it('should register request hooks without affecting request lifecycle', async () => {
    const app = createPluginTestApp();

    registerRequestLogger(app);
    app.get('/ping', async () => ({ pong: true }));

    const response = await app.inject({ method: 'GET', url: '/ping' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ pong: true });

    await app.close();
  });

  it('should build structured log payloads including tenant context', async () => {
    const app = createPluginTestApp();

    await app.register(tenantPlugin, {
      resolver: {
        exists: async () => true,
      },
    });

    app.get('/log-shape', async (request, reply) => ({
      start: buildRequestStartLog(request),
      end: buildRequestEndLog(request, reply),
    }));

    const response = await app.inject({
      method: 'GET',
      url: '/log-shape',
      headers: {
        'x-tenant-id': 'tenant-55',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().start.tenantId).toBe('tenant-55');
    expect(response.json().end.tenantId).toBe('tenant-55');
    expect(response.json().end.durationMs).toBeGreaterThanOrEqual(0);

    await app.close();
  });

  it('should default response duration to zero when elapsedTime is not numeric', () => {
    const endPayload = buildRequestEndLog(
      {
        id: 'req-1',
        method: 'GET',
        url: '/x',
        tenantId: null,
      },
      {
        statusCode: 204,
      },
    );

    expect(endPayload.durationMs).toBe(0);
  });
});

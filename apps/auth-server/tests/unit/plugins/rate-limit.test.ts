import { describe, expect, it } from 'vitest';

import { rateLimitPlugin } from '../../../src/plugins/rate-limit.js';
import { createPluginTestApp } from '../../helpers/app.js';
import { createTestConfig } from '../../helpers/config.js';

describe('rateLimitPlugin', () => {
  it('should enforce global limits after max requests are exceeded', async () => {
    const config = createTestConfig();
    const app = createPluginTestApp({
      ...config,
      rateLimit: {
        globalMax: 2,
        globalWindow: '1 minute',
      },
    });

    await app.register(rateLimitPlugin);
    app.get('/limited', async () => ({ ok: true }));

    const first = await app.inject({ method: 'GET', url: '/limited' });
    const second = await app.inject({ method: 'GET', url: '/limited' });
    const third = await app.inject({ method: 'GET', url: '/limited' });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(third.statusCode).toBe(429);

    await app.close();
  });
});

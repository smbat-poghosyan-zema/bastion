import { describe, expect, it } from 'vitest';

import { securityHeadersPlugin } from '../../../src/plugins/security-headers.js';
import { createPluginTestApp } from '../../helpers/app.js';
import { createTestConfig } from '../../helpers/config.js';

describe('securityHeadersPlugin', () => {
  it('should apply security and CORS headers for allowed origins', async () => {
    const baseConfig = createTestConfig();
    const app = createPluginTestApp({
      ...baseConfig,
      server: {
        ...baseConfig.server,
        corsOrigins: ['http://client.example.com'],
      },
    });

    await app.register(securityHeadersPlugin);
    app.get('/headers', async () => ({ ok: true }));

    const response = await app.inject({
      method: 'GET',
      url: '/headers',
      headers: {
        origin: 'http://client.example.com',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('http://client.example.com');
    expect(response.headers['x-frame-options']).toBeDefined();
    expect(response.headers['strict-transport-security']).toContain('max-age=');

    await app.close();
  });

  it('should reject disallowed CORS origins', async () => {
    const app = createPluginTestApp();

    await app.register(securityHeadersPlugin);
    app.get('/headers', async () => ({ ok: true }));

    const response = await app.inject({
      method: 'GET',
      url: '/headers',
      headers: {
        origin: 'http://evil.example.com',
      },
    });

    expect(response.statusCode).toBe(500);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();

    await app.close();
  });
});

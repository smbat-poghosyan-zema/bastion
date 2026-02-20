import { describe, expect, it } from 'vitest';

import { createApp } from '../../src/server.js';
import { createTestConfig } from '../helpers/config.js';

describe('auth-server package', () => {
  it('should build an app instance', async () => {
    const app = await createApp({
      config: createTestConfig(),
      enableInfrastructurePlugins: false,
      logger: false,
    });

    expect(app).toBeDefined();

    await app.close();
  });
});

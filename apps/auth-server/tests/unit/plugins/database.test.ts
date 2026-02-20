import { afterEach, describe, expect, it, vi } from 'vitest';

import { databasePlugin } from '../../../src/plugins/database.js';
import { createPluginTestApp } from '../../helpers/app.js';

describe('databasePlugin', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should decorate database and register readiness check when enabled', async () => {
    const app = createPluginTestApp();
    const healthCheck = vi.fn(async () => undefined);
    const disconnect = vi.fn(async () => undefined);

    await app.register(databasePlugin, {
      databaseFactory: () => ({
        db: {},
        pool: {
          connect: vi.fn(),
        },
        healthCheck,
        disconnect,
      }),
    });

    expect(app.database).not.toBeNull();
    expect(app.withTenantContext).not.toBeNull();
    expect(app.readinessChecks).toHaveLength(1);
    expect(app.readinessChecks[0]?.name).toBe('database');

    await app.readinessChecks[0]?.check();
    expect(healthCheck).toHaveBeenCalledOnce();

    await app.close();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('should keep database decoration null when disabled', async () => {
    const app = createPluginTestApp();

    await app.register(databasePlugin, {
      enabled: false,
    });

    expect(app.database).toBeNull();
    expect(app.withTenantContext).toBeNull();
    expect(app.readinessChecks).toHaveLength(0);

    await app.close();
  });
});

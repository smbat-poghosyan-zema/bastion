import { describe, expect, it, vi } from 'vitest';

import { valkeyPlugin } from '../../../src/plugins/valkey.js';
import { createPluginTestApp } from '../../helpers/app.js';

describe('valkeyPlugin', () => {
  it('should decorate valkey and register readiness check when enabled', async () => {
    const app = createPluginTestApp();
    const ping = vi.fn(async () => 'PONG');
    const quit = vi.fn(async () => 'OK');

    await app.register(valkeyPlugin, {
      createClient: () => ({
        ping,
        quit,
        connect: vi.fn(async () => undefined),
        get: vi.fn(async () => null),
        set: vi.fn(async () => 'OK'),
      }),
    });

    expect(app.valkey).not.toBeNull();
    expect(app.readinessChecks).toHaveLength(1);
    expect(app.readinessChecks[0]?.name).toBe('valkey');

    await app.readinessChecks[0]?.check();
    expect(ping).toHaveBeenCalledOnce();

    await app.close();
    expect(quit).toHaveBeenCalledOnce();
  });

  it('should keep valkey null when disabled', async () => {
    const app = createPluginTestApp();

    await app.register(valkeyPlugin, { enabled: false });

    expect(app.valkey).toBeNull();
    expect(app.readinessChecks).toHaveLength(0);

    await app.close();
  });
});

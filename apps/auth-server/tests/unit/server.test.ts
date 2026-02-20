import { describe, expect, it, vi } from 'vitest';

import { bootstrapAuthorizationModel, createApp, start } from '../../src/server.js';
import { createTestConfig, createTestEnv } from '../helpers/config.js';

import type { AuthzClient } from '@bastion/auth-authz';

describe('server', () => {
  it('should create app with health endpoints when infrastructure plugins are disabled', async () => {
    const app = await createApp({
      config: createTestConfig(),
      enableInfrastructurePlugins: false,
      logger: false,
    });

    const liveness = await app.inject({ method: 'GET', url: '/health' });
    const readiness = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(liveness.statusCode).toBe(200);
    expect(readiness.statusCode).toBe(200);

    await app.close();
  });

  it('should start the server using provided appFactory', async () => {
    const fakeApp = {
      listen: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
      log: {
        error: vi.fn(),
      },
    };

    await start({
      config: createTestConfig(),
      appFactory: async () => fakeApp,
    });

    expect(fakeApp.listen).toHaveBeenCalledWith({ port: 3000, host: '127.0.0.1' });
  });

  it('should close app and exit when listen throws', async () => {
    const fakeApp = {
      listen: vi.fn(async () => {
        throw new Error('listen failed');
      }),
      close: vi.fn(async () => undefined),
      log: {
        error: vi.fn(),
      },
    };

    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: number) => {
      throw new Error(`exit-${code ?? 0}`);
    });

    await expect(() =>
      start({
        config: createTestConfig(),
        appFactory: async () => fakeApp,
      }),
    ).rejects.toThrow('exit-1');

    expect(fakeApp.close).toHaveBeenCalledOnce();
    expect(fakeApp.log.error).toHaveBeenCalled();

    exitSpy.mockRestore();
  });

  it('should load config from environment when createApp is called without options', async () => {
    const originalEnv = { ...process.env };
    Object.assign(process.env, createTestEnv());
    try {
      const app = await createApp();
      const health = await app.inject({ method: 'GET', url: '/health' });

      expect(health.statusCode).toBe(200);
      expect(app.database).not.toBeNull();
      expect(app.valkey).not.toBeNull();

      await app.close();
    } finally {
      process.env = originalEnv;
    }
  });

  it('should load config in start() when no config is passed', async () => {
    const originalEnv = { ...process.env };
    Object.assign(process.env, createTestEnv());

    const fakeApp = {
      listen: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
      log: {
        error: vi.fn(),
      },
    };

    try {
      await start({
        appFactory: async () => fakeApp,
      });

      expect(fakeApp.listen).toHaveBeenCalledOnce();
    } finally {
      process.env = originalEnv;
    }
  });

  it('should log non-Error listen failures as strings before exiting', async () => {
    const fakeApp = {
      listen: vi.fn(async () => {
        throw 'listen failed';
      }),
      close: vi.fn(async () => undefined),
      log: {
        error: vi.fn(),
      },
    };

    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: number) => {
      throw new Error(`exit-${code ?? 0}`);
    });

    await expect(() =>
      start({
        config: createTestConfig(),
        appFactory: async () => fakeApp,
      }),
    ).rejects.toThrow('exit-1');

    expect(fakeApp.log.error).toHaveBeenCalledWith(
      { error: 'listen failed' },
      'Failed to start auth-server.',
    );

    exitSpy.mockRestore();
  });
});

describe('bootstrapAuthorizationModel', () => {
  it('should call writeModel with the parsed authorization model', async () => {
    const writeModel = vi.fn<AuthzClient['writeModel']>().mockResolvedValue('model-id');
    const authzClient: AuthzClient = {
      check: vi.fn(),
      batchCheck: vi.fn(),
      listObjects: vi.fn(),
      listRelations: vi.fn(),
      writeTuple: vi.fn(),
      deleteTuple: vi.fn(),
      writeModel,
      initializeStore: vi.fn(),
    };

    await bootstrapAuthorizationModel(authzClient);

    expect(writeModel).toHaveBeenCalledOnce();
    const callArg = writeModel.mock.calls[0]?.[0];
    expect(callArg).toBeDefined();
    expect(callArg?.schema_version).toBe('1.1');
    expect(callArg?.type_definitions).toBeDefined();
    expect(Array.isArray(callArg?.type_definitions)).toBe(true);
  });

  it('should not throw when writeModel rejects', async () => {
    const writeModel = vi.fn<AuthzClient['writeModel']>().mockRejectedValue(new Error('FGA unavailable'));
    const authzClient: AuthzClient = {
      check: vi.fn(),
      batchCheck: vi.fn(),
      listObjects: vi.fn(),
      listRelations: vi.fn(),
      writeTuple: vi.fn(),
      deleteTuple: vi.fn(),
      writeModel,
      initializeStore: vi.fn(),
    };

    await expect(bootstrapAuthorizationModel(authzClient)).resolves.toBeUndefined();
  });
});

import { describe, expect, it, vi } from 'vitest';

import { authPlugin, requireAuth, requireScopes } from '../../../src/plugins/auth.js';
import { sessionPlugin } from '../../../src/plugins/session.js';
import { createPluginTestApp } from '../../helpers/app.js';

describe('authPlugin', () => {
  it('should attach authenticated user from bearer token', async () => {
    const app = createPluginTestApp();

    await app.register(authPlugin, {
      tokenVerifier: {
        verify: vi.fn(async () => ({
          sub: 'user-1',
          scopes: ['read:profile'],
          tenantId: 'tenant-1',
        })),
      },
    });

    app.get('/protected', { preHandler: requireAuth }, async (request) => ({
      userId: request.user?.sub,
    }));

    const response = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: {
        authorization: 'Bearer token-value',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ userId: 'user-1' });

    await app.close();
  });

  it('should reject malformed authorization header', async () => {
    const app = createPluginTestApp();

    await app.register(authPlugin);
    app.get('/protected', async () => ({ ok: true }));

    const response = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: {
        authorization: 'InvalidHeader',
      },
    });

    expect(response.statusCode).toBe(401);

    await app.close();
  });

  it('should enforce required scopes', async () => {
    const app = createPluginTestApp();

    await app.register(authPlugin, {
      tokenVerifier: {
        verify: vi.fn(async () => ({
          sub: 'user-1',
          scopes: ['read:profile'],
        })),
      },
    });

    app.get(
      '/scoped',
      {
        preHandler: [requireAuth, requireScopes(['write:profile'])],
      },
      async () => ({ ok: true }),
    );

    const response = await app.inject({
      method: 'GET',
      url: '/scoped',
      headers: {
        authorization: 'Bearer token-value',
      },
    });

    expect(response.statusCode).toBe(403);

    await app.close();
  });

  it('should fall back to session store when bearer token is missing', async () => {
    const app = createPluginTestApp();

    app.valkey = {
      get: vi.fn(async () => null),
      set: vi.fn(async () => 'OK'),
    };

    const sessionStore = {
      get: vi.fn(async () => ({
        _tag: 'Ok',
        value: {
          userId: 'session-user',
          tenantId: 'tenant-9',
        },
      })),
    };

    await app.register(sessionPlugin, {
      sessionStoreFactory: () => sessionStore,
    });
    await app.register(authPlugin, {
      allowSessionFallback: true,
    });

    app.get('/session-auth', { preHandler: requireAuth }, async (request) => ({
      userId: request.user?.sub,
      tenantId: request.user?.tenantId,
    }));

    const response = await app.inject({
      method: 'GET',
      url: '/session-auth',
      headers: {
        cookie: 'bastion_sid=session-123',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      userId: 'session-user',
      tenantId: 'tenant-9',
    });

    await app.close();
  });

  it('should return 401 when protected route is accessed without authentication', async () => {
    const app = createPluginTestApp();

    await app.register(authPlugin, {
      allowSessionFallback: false,
    });

    app.get('/protected-missing', { preHandler: requireAuth }, async () => ({ ok: true }));

    const response = await app.inject({
      method: 'GET',
      url: '/protected-missing',
    });

    expect(response.statusCode).toBe(401);

    await app.close();
  });

  it('should use default token verifier when explicit verifier is not configured', async () => {
    const app = createPluginTestApp();

    await app.register(authPlugin);
    app.get('/default-verifier', async () => ({ ok: true }));

    const response = await app.inject({
      method: 'GET',
      url: '/default-verifier',
      headers: {
        authorization: 'Bearer token-value',
      },
    });

    expect(response.statusCode).toBe(401);

    await app.close();
  });

  it('should evaluate OpenFGA readiness check status', async () => {
    const app = createPluginTestApp();

    await app.register(authPlugin, {
      allowSessionFallback: false,
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 200 }));
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 500 }));

    const openfgaCheck = app.readinessChecks.find((check) => check.name === 'openfga');
    expect(openfgaCheck).toBeDefined();

    await expect(openfgaCheck?.check()).resolves.toBeUndefined();
    await expect(openfgaCheck?.check()).rejects.toThrow('OpenFGA readiness failed');

    fetchSpy.mockRestore();
    await app.close();
  });
});

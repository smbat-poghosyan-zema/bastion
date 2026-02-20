import { describe, expect, it, vi } from 'vitest';

import { requireTenant, tenantPlugin } from '../../../src/plugins/tenant.js';
import { createPluginTestApp } from '../../helpers/app.js';

describe('tenantPlugin', () => {
  it('should extract tenant id from header and allow request when tenant exists', async () => {
    const app = createPluginTestApp();
    const resolver = { exists: vi.fn(async () => true) };

    await app.register(tenantPlugin, { resolver });

    app.get('/tenant', { preHandler: requireTenant() }, async (request) => ({
      tenantId: request.tenantId,
    }));

    const response = await app.inject({
      method: 'GET',
      url: '/tenant',
      headers: {
        'x-tenant-id': 'tenant-123',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ tenantId: 'tenant-123' });
    expect(resolver.exists).toHaveBeenCalledWith('tenant-123');

    await app.close();
  });

  it('should fail with bad request when tenant is required but missing', async () => {
    const app = createPluginTestApp();

    await app.register(tenantPlugin);

    app.get('/tenant', { preHandler: requireTenant() }, async () => ({ ok: true }));

    const response = await app.inject({
      method: 'GET',
      url: '/tenant',
    });

    expect(response.statusCode).toBe(400);

    await app.close();
  });

  it('should reject request when tenant resolver does not find tenant', async () => {
    const app = createPluginTestApp();

    await app.register(tenantPlugin, {
      resolver: {
        exists: vi.fn(async () => false),
      },
    });

    app.get('/tenant', async (request) => ({ tenantId: request.tenantId }));

    const response = await app.inject({
      method: 'GET',
      url: '/tenant',
      headers: {
        'x-tenant-id': 'tenant-missing',
      },
    });

    expect(response.statusCode).toBe(400);

    await app.close();
  });

  it('should cache tenant existence lookup in valkey', async () => {
    const app = createPluginTestApp();
    const cache = new Map<string, string>();
    const resolver = { exists: vi.fn(async () => true) };

    app.valkey = {
      get: vi.fn(async (key: string) => cache.get(key) ?? null),
      set: vi.fn(async (key: string, value: string) => {
        cache.set(key, value);
        return 'OK';
      }),
    };

    await app.register(tenantPlugin, { resolver });

    app.get('/tenant', async (request) => ({ tenantId: request.tenantId }));

    await app.inject({
      method: 'GET',
      url: '/tenant',
      headers: {
        'x-tenant-id': 'tenant-cached',
      },
    });

    await app.inject({
      method: 'GET',
      url: '/tenant',
      headers: {
        'x-tenant-id': 'tenant-cached',
      },
    });

    expect(resolver.exists).toHaveBeenCalledTimes(1);

    await app.close();
  });

  it('should reject request when valkey cache indicates tenant is unavailable', async () => {
    const app = createPluginTestApp();
    app.valkey = {
      get: vi.fn(async () => '0'),
      set: vi.fn(async () => 'OK'),
    };

    await app.register(tenantPlugin);
    app.get('/tenant', async () => ({ ok: true }));

    const response = await app.inject({
      method: 'GET',
      url: '/tenant',
      headers: {
        'x-tenant-id': 'tenant-blocked',
      },
    });

    expect(response.statusCode).toBe(400);

    await app.close();
  });

  it('should use default resolver when resolver is not provided', async () => {
    const app = createPluginTestApp();

    await app.register(tenantPlugin);
    app.get('/tenant-default', async (request) => ({ tenantId: request.tenantId }));

    const response = await app.inject({
      method: 'GET',
      url: '/tenant-default',
      headers: {
        'x-tenant-id': 'tenant-default',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ tenantId: 'tenant-default' });

    await app.close();
  });
});

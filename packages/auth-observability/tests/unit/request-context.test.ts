import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';

import { createRequestContext, createRequestContextPlugin } from '../../src/request-context.js';

describe('createRequestContext', () => {
  it('should return undefined when context is read outside of an active request scope', () => {
    const context = createRequestContext();

    expect(context.get()).toBeUndefined();
    expect(() => context.set({ userId: 'user-1' })).not.toThrow();
  });

  it('should update values inside active request scope when set is called', () => {
    const context = createRequestContext();

    context.run({ requestId: 'req-1' }, () => {
      context.set({ userId: 'user-1' });
      expect(context.get()).toEqual({ requestId: 'req-1', userId: 'user-1' });
    });
  });
});

describe('createRequestContextPlugin', () => {
  it('should initialize request context from request headers when request starts', async () => {
    const app = Fastify();
    const context = createRequestContext();

    await app.register(createRequestContextPlugin(context));
    app.get('/context', async (request) => {
      request.requestContext?.set({ userId: 'user-123' });
      return request.requestContext?.get() ?? {};
    });

    const response = await app.inject({
      method: 'GET',
      url: '/context',
      headers: {
        'x-request-id': 'req-123',
        'x-tenant-id': 'tenant-123',
        traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(parseJsonObject(response.body)).toEqual({
      requestId: 'req-123',
      tenantId: 'tenant-123',
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      ipAddress: '127.0.0.1',
      userId: 'user-123',
    });

    await app.close();
  });

  it('should fallback to Fastify generated request id when x-request-id is missing', async () => {
    const app = Fastify();
    const context = createRequestContext();

    await app.register(createRequestContextPlugin(context));
    app.get('/context', async (request) => request.requestContext?.get() ?? {});

    const response = await app.inject({
      method: 'GET',
      url: '/context',
    });

    expect(response.statusCode).toBe(200);
    const payload = parseJsonObject(response.body);
    expect(typeof payload.requestId).toBe('string');
    expect(String(payload.requestId).length).toBeGreaterThan(0);

    await app.close();
  });

  it('should read first value from array headers and ignore malformed traceparent header', async () => {
    const app = Fastify();
    const context = createRequestContext();

    await app.register(createRequestContextPlugin(context));
    app.get('/context', async (request) => request.requestContext?.get() ?? {});

    const response = await app.inject({
      method: 'GET',
      url: '/context',
      headers: {
        'x-request-id': ['req-primary', 'req-secondary'],
        traceparent: 'malformed-traceparent',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(parseJsonObject(response.body)).toEqual({
      requestId: 'req-primary,req-secondary',
      ipAddress: '127.0.0.1',
    });

    await app.close();
  });
});

function parseJsonObject(json: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    return parsed;
  }

  return {};
}

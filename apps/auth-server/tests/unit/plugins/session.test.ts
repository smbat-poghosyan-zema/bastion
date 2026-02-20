import { describe, expect, it, vi } from 'vitest';

import { readSessionCookie, sessionPlugin } from '../../../src/plugins/session.js';
import { createPluginTestApp } from '../../helpers/app.js';

describe('sessionPlugin', () => {
  it('should create session store when valkey client exists', async () => {
    const app = createPluginTestApp();
    app.valkey = {
      get: vi.fn(async () => null),
      set: vi.fn(async () => 'OK'),
    };

    const fakeStore = {
      get: vi.fn(async () => ({ _tag: 'Err', error: new Error('missing') })),
    };

    const sessionStoreFactory = vi.fn(() => fakeStore);

    await app.register(sessionPlugin, { sessionStoreFactory });

    expect(sessionStoreFactory).toHaveBeenCalledOnce();
    expect(app.sessionStore).toBe(fakeStore);

    await app.close();
  });

  it('should extract session id from cookie header during request', async () => {
    const app = createPluginTestApp();

    await app.register(sessionPlugin);
    app.get('/session', async (request) => ({ sessionId: request.sessionId }));

    const response = await app.inject({
      method: 'GET',
      url: '/session',
      headers: {
        cookie: 'a=b; bastion_sid=abc123; c=d',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ sessionId: 'abc123' });

    await app.close();
  });

  it('should return null when cookie header is missing or cookie does not exist', () => {
    expect(readSessionCookie(undefined, 'bastion_sid')).toBeNull();
    expect(readSessionCookie('foo=bar', 'bastion_sid')).toBeNull();
    expect(readSessionCookie('bastion_sid=a%3Db', 'bastion_sid')).toBe('a=b');
  });

  it('should create default session store when valkey exists and no custom factory is provided', async () => {
    const app = createPluginTestApp();
    app.valkey = {
      get: vi.fn(async () => null),
      set: vi.fn(async () => 'OK'),
      zadd: vi.fn(async () => 0),
      zcard: vi.fn(async () => 0),
      zrange: vi.fn(async () => []),
      del: vi.fn(async () => 0),
      zrem: vi.fn(async () => 0),
      ttl: vi.fn(async () => 0),
      pipeline: vi.fn(() => ({
        del: vi.fn(),
        zrem: vi.fn(),
        exec: vi.fn(async () => []),
      })),
    };

    await app.register(sessionPlugin);

    expect(app.sessionStore).not.toBeNull();

    await app.close();
  });
});

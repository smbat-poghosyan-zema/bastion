import { describe, it, expect, beforeEach, vi } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';
import type { CreateSession } from '@bastion/auth-types';

import { createSessionStore } from '../../../src/sessions/session-store.js';
import type { SessionStore } from '../../../src/sessions/session-store.js';

/**
 * Creates a minimal mock Redis client for unit testing the session store.
 * This mock simulates a Redis key-value store and sorted set in memory.
 */
function createMockRedis() {
  const store = new Map<string, { value: string; expireAt: number | null }>();
  const sortedSets = new Map<string, Map<string, number>>();

  const mock = {
    set: vi.fn(async (key: string, value: string, ...args: unknown[]) => {
      let expireAt: number | null = null;
      if (args[0] === 'EX' && typeof args[1] === 'number') {
        expireAt = Date.now() + args[1] * 1000;
      }
      store.set(key, { value, expireAt });
      return 'OK';
    }),

    get: vi.fn(async (key: string) => {
      const entry = store.get(key);
      if (entry === undefined) return null;
      if (entry.expireAt !== null && Date.now() > entry.expireAt) {
        store.delete(key);
        return null;
      }
      return entry.value;
    }),

    del: vi.fn(async (key: string) => {
      const existed = store.has(key);
      store.delete(key);
      return existed ? 1 : 0;
    }),

    ttl: vi.fn(async (key: string) => {
      const entry = store.get(key);
      if (entry === undefined) return -2;
      if (entry.expireAt === null) return -1;
      const remaining = Math.ceil((entry.expireAt - Date.now()) / 1000);
      return remaining > 0 ? remaining : -2;
    }),

    zadd: vi.fn(async (key: string, score: number, member: string) => {
      let set = sortedSets.get(key);
      if (set === undefined) {
        set = new Map();
        sortedSets.set(key, set);
      }
      const isNew = !set.has(member);
      set.set(member, score);
      return isNew ? 1 : 0;
    }),

    zcard: vi.fn(async (key: string) => {
      const set = sortedSets.get(key);
      return set !== undefined ? set.size : 0;
    }),

    zrange: vi.fn(async (key: string, start: number, stop: number) => {
      const set = sortedSets.get(key);
      if (set === undefined) return [];
      const sorted = [...set.entries()].sort((a, b) => a[1] - b[1]);
      const len = sorted.length;
      const realStop = stop < 0 ? len + stop : stop;
      return sorted.slice(start, realStop + 1).map(([member]) => member);
    }),

    zrem: vi.fn(async (key: string, member: string) => {
      const set = sortedSets.get(key);
      if (set === undefined) return 0;
      const existed = set.has(member);
      set.delete(member);
      return existed ? 1 : 0;
    }),

    pipeline: vi.fn(() => {
      const commands: Array<{ cmd: string; args: unknown[] }> = [];
      const pipe = {
        get: (key: string) => {
          commands.push({ cmd: 'get', args: [key] });
          return pipe;
        },
        del: (key: string) => {
          commands.push({ cmd: 'del', args: [key] });
          return pipe;
        },
        zrem: (key: string, member: string) => {
          commands.push({ cmd: 'zrem', args: [key, member] });
          return pipe;
        },
        exec: async () => {
          const results: Array<[Error | null, unknown]> = [];
          for (const { cmd, args } of commands) {
            try {
              const fn = mock[cmd as keyof typeof mock] as (...a: unknown[]) => Promise<unknown>;
              const result = await fn(...args);
              results.push([null, result]);
            } catch (e) {
              results.push([e instanceof Error ? e : new Error(String(e)), null]);
            }
          }
          return results;
        },
      };
      return pipe;
    }),

    // Expose internals for test assertions
    _store: store,
    _sortedSets: sortedSets,
  };

  return mock;
}

function testCreateSession(overrides?: Partial<CreateSession>): CreateSession {
  return {
    userId: '550e8400-e29b-41d4-a716-446655440000',
    tenantId: '660e8400-e29b-41d4-a716-446655440000',
    ipAddress: '127.0.0.1',
    userAgent: 'TestAgent/1.0',
    expiresAt: new Date(Date.now() + 86400_000),
    ...overrides,
  };
}

describe('createSessionStore', () => {
  let mockRedis: ReturnType<typeof createMockRedis>;
  let store: SessionStore;

  beforeEach(() => {
    mockRedis = createMockRedis();
    // SAFETY: mock implements the Redis interface subset we use
    store = createSessionStore({ redis: mockRedis as never, keyPrefix: 'test:session:' });
  });

  describe('create', () => {
    it('should create a session and return Ok with session data', async () => {
      const input = testCreateSession();
      const result = await store.create(input);

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        const session = result.value;
        expect(session.id).toHaveLength(32);
        expect(session.userId).toBe(input.userId);
        expect(session.tenantId).toBe(input.tenantId);
        expect(session.ipAddress).toBe(input.ipAddress);
        expect(session.userAgent).toBe(input.userAgent);
        expect(session.expiresAt).toEqual(input.expiresAt);
        expect(session.createdAt).toBeInstanceOf(Date);
        expect(session.lastActiveAt).toBeInstanceOf(Date);
      }
    });

    it('should store the session in Redis with correct key', async () => {
      const result = await store.create(testCreateSession());
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(mockRedis.set).toHaveBeenCalledWith(
          `test:session:${result.value.id}`,
          expect.any(String),
          'EX',
          expect.any(Number),
        );
      }
    });

    it('should add session to user session set', async () => {
      const input = testCreateSession();
      await store.create(input);
      expect(mockRedis.zadd).toHaveBeenCalledWith(
        `test:session:user:${input.tenantId}:${input.userId}`,
        expect.any(Number),
        expect.any(String),
      );
    });

    it('should evict oldest sessions when maxPerUser is exceeded', async () => {
      const smallStore = createSessionStore({
        redis: mockRedis as never,
        keyPrefix: 'test:session:',
        maxPerUser: 2,
      });

      const input = testCreateSession();
      const r1 = await smallStore.create(input);
      const r2 = await smallStore.create(input);
      const r3 = await smallStore.create(input);

      expect(isOk(r1)).toBe(true);
      expect(isOk(r2)).toBe(true);
      expect(isOk(r3)).toBe(true);

      // The first session should have been evicted
      if (isOk(r1)) {
        const evicted = await store.get(r1.value.id);
        expect(isErr(evicted)).toBe(true);
      }

      // The second and third should still exist
      if (isOk(r2)) {
        const second = await store.get(r2.value.id);
        expect(isOk(second)).toBe(true);
      }
      if (isOk(r3)) {
        const third = await store.get(r3.value.id);
        expect(isOk(third)).toBe(true);
      }
    });

    it('should return an error when redis set fails', async () => {
      mockRedis.set.mockRejectedValueOnce(new Error('redis set failed'));

      const result = await store.create(testCreateSession());

      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('SESSION_CREATE_FAILED');
      }
    });
  });

  describe('get', () => {
    it('should return Ok with session when it exists', async () => {
      const createResult = await store.create(testCreateSession());
      expect(isOk(createResult)).toBe(true);
      if (isOk(createResult)) {
        const getResult = await store.get(createResult.value.id);
        expect(isOk(getResult)).toBe(true);
        if (isOk(getResult)) {
          expect(getResult.value.id).toBe(createResult.value.id);
          expect(getResult.value.userId).toBe(createResult.value.userId);
        }
      }
    });

    it('should return Err when session does not exist', async () => {
      const result = await store.get('non-existent-session-id');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('SESSION_NOT_FOUND');
      }
    });
  });

  describe('touch', () => {
    it('should update lastActiveAt and return Ok', async () => {
      const createResult = await store.create(testCreateSession());
      expect(isOk(createResult)).toBe(true);
      if (isOk(createResult)) {
        const originalLastActive = createResult.value.lastActiveAt;

        // Small delay to ensure timestamp differs
        await new Promise((resolve) => setTimeout(resolve, 10));

        const touchResult = await store.touch(createResult.value.id);
        expect(isOk(touchResult)).toBe(true);
        if (isOk(touchResult)) {
          expect(touchResult.value.lastActiveAt.getTime()).toBeGreaterThanOrEqual(
            originalLastActive.getTime(),
          );
          expect(touchResult.value.id).toBe(createResult.value.id);
        }
      }
    });

    it('should return Err when session does not exist', async () => {
      const result = await store.touch('non-existent-session-id');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('SESSION_NOT_FOUND');
      }
    });

    it('should persist touch without EX when ttl is non-positive', async () => {
      const createResult = await store.create(testCreateSession());
      expect(isOk(createResult)).toBe(true);
      if (!isOk(createResult)) return;

      mockRedis.ttl.mockResolvedValueOnce(-1);

      const result = await store.touch(createResult.value.id);
      expect(isOk(result)).toBe(true);

      const lastSetCall = mockRedis.set.mock.calls[mockRedis.set.mock.calls.length - 1];
      expect(lastSetCall).toHaveLength(2);
      expect(lastSetCall?.[0]).toBe(`test:session:${createResult.value.id}`);
    });
  });

  describe('destroy', () => {
    it('should delete the session and return Ok', async () => {
      const createResult = await store.create(testCreateSession());
      expect(isOk(createResult)).toBe(true);
      if (isOk(createResult)) {
        const destroyResult = await store.destroy(createResult.value.id);
        expect(isOk(destroyResult)).toBe(true);
        if (isOk(destroyResult)) {
          expect(destroyResult.value).toBe(true);
        }

        // Verify it's actually gone
        const getResult = await store.get(createResult.value.id);
        expect(isErr(getResult)).toBe(true);
      }
    });

    it('should remove the session from the user session set', async () => {
      const createResult = await store.create(testCreateSession());
      expect(isOk(createResult)).toBe(true);
      if (isOk(createResult)) {
        await store.destroy(createResult.value.id);
        expect(mockRedis.zrem).toHaveBeenCalled();
      }
    });

    it('should return Err when session does not exist', async () => {
      const result = await store.destroy('non-existent-session-id');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('SESSION_NOT_FOUND');
      }
    });
  });

  describe('destroyAllForUser', () => {
    it('should destroy all sessions for a user and return the count', async () => {
      const input = testCreateSession();
      await store.create(input);
      await store.create(input);
      await store.create(input);

      const result = await store.destroyAllForUser(input.userId, input.tenantId);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(3);
      }
    });

    it('should return 0 when user has no sessions', async () => {
      const result = await store.destroyAllForUser('no-user', 'no-tenant');
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(0);
      }
    });

    it('should return an error when redis zrange fails', async () => {
      mockRedis.zrange.mockRejectedValueOnce(new Error('zrange failed'));

      const result = await store.destroyAllForUser('user-id', 'tenant-id');

      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('SESSION_DESTROY_ALL_FAILED');
      }
    });
  });

  describe('listForUser', () => {
    it('should return all sessions for a user', async () => {
      const input = testCreateSession();
      await store.create(input);
      await store.create(input);

      const result = await store.listForUser(input.userId, input.tenantId);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toHaveLength(2);
        for (const session of result.value) {
          expect(session.userId).toBe(input.userId);
          expect(session.tenantId).toBe(input.tenantId);
        }
      }
    });

    it('should return empty array when user has no sessions', async () => {
      const result = await store.listForUser('no-user', 'no-tenant');
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toEqual([]);
      }
    });

    it('should clean up stale references for expired sessions', async () => {
      const input = testCreateSession({
        expiresAt: new Date(Date.now() + 1000),
      });

      const createResult = await store.create(input);
      expect(isOk(createResult)).toBe(true);

      // Manually delete the session key (simulating TTL expiration)
      if (isOk(createResult)) {
        const key = `test:session:${createResult.value.id}`;
        mockRedis._store.delete(key);
      }

      const result = await store.listForUser(input.userId, input.tenantId);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toHaveLength(0);
      }
    });

    it('should return an error when redis zrange fails', async () => {
      mockRedis.zrange.mockRejectedValueOnce(new Error('zrange failed'));

      const result = await store.listForUser('user-id', 'tenant-id');

      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('SESSION_LIST_FAILED');
      }
    });
  });
});

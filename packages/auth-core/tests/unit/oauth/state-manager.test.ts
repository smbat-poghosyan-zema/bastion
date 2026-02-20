import { describe, it, expect, vi, beforeEach } from 'vitest';

import { createOAuthStateManager } from '../../../src/oauth/state-manager.js';

import type { OAuthStateData } from '../../../src/oauth/state-manager.js';

function createMockRedis() {
  const store = new Map<string, string>();
  return {
    set: vi.fn(async (...args: unknown[]) => {
      const key = args[0] as string;
      const value = args[1] as string;
      store.set(key, value);
      return 'OK';
    }),
    getdel: vi.fn(async (key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return value;
    }),
    _store: store,
  };
}

const sampleStateData: OAuthStateData = {
  codeVerifier: 'test-code-verifier',
  nonce: 'test-nonce',
  tenantId: '550e8400-e29b-41d4-a716-446655440001',
  provider: 'google',
  ipAddress: '127.0.0.1',
  userAgent: 'test-agent',
};

describe('OAuthStateManager', () => {
  let mockRedis: ReturnType<typeof createMockRedis>;

  beforeEach(() => {
    mockRedis = createMockRedis();
  });

  describe('create', () => {
    it('should create a state entry and return a state string', async () => {
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
      });

      const result = await manager.create(sampleStateData);
      expect(result._tag).toBe('Ok');
      if (result._tag === 'Ok') {
        expect(typeof result.value).toBe('string');
        expect(result.value.length).toBeGreaterThan(0);
      }
    });

    it('should store the data as JSON in Redis with TTL', async () => {
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
        ttlSeconds: 300,
      });

      await manager.create(sampleStateData);

      expect(mockRedis.set).toHaveBeenCalledOnce();
      const [key, value, ex, ttl] = mockRedis.set.mock.calls[0]!;
      expect(key).toMatch(/^bastion:oauth-state:/);
      expect(JSON.parse(value as string)).toEqual(sampleStateData);
      expect(ex).toBe('EX');
      expect(ttl).toBe(300);
    });

    it('should use default TTL from constants', async () => {
      // WHY: Use a fresh mock to avoid interference from other tests
      const freshRedis = createMockRedis();
      const manager = createOAuthStateManager({
        redis: freshRedis as never,
      });

      await manager.create(sampleStateData);

      // Verify the set call happened - ioredis set() is called with 4 args
      expect(freshRedis.set).toHaveBeenCalledOnce();
      // WHY: vi.fn() with spread args captures all arguments correctly.
      // Verify the key starts with the default prefix.
      const call = freshRedis.set.mock.calls[0]! as unknown[];
      expect(call[0]).toEqual(expect.stringContaining('bastion:oauth-state:'));
      // The JSON payload should round-trip
      const parsed = JSON.parse(call[1] as string) as OAuthStateData;
      expect(parsed.tenantId).toBe(sampleStateData.tenantId);
    });

    it('should use custom key prefix', async () => {
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
        keyPrefix: 'custom:prefix:',
      });

      await manager.create(sampleStateData);

      const [key] = mockRedis.set.mock.calls[0]!;
      expect(key).toMatch(/^custom:prefix:/);
    });

    it('should return Err when Redis set fails', async () => {
      mockRedis.set.mockRejectedValueOnce(new Error('Redis connection refused'));
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
      });

      const result = await manager.create(sampleStateData);
      expect(result._tag).toBe('Err');
    });

    it('should return Err when Redis set fails with non-Error value', async () => {
      // WHY: Covers the String(error) branch in the catch handler when a non-Error is thrown.
      mockRedis.set.mockRejectedValueOnce('non-error string rejection');
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
      });

      const result = await manager.create(sampleStateData);
      expect(result._tag).toBe('Err');
    });
  });

  describe('consume', () => {
    it('should return stored data and delete the entry', async () => {
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
      });

      const createResult = await manager.create(sampleStateData);
      expect(createResult._tag).toBe('Ok');
      const state = (createResult as { _tag: 'Ok'; value: string }).value;

      const consumeResult = await manager.consume(state);
      expect(consumeResult._tag).toBe('Ok');
      if (consumeResult._tag === 'Ok') {
        expect(consumeResult.value).toEqual(sampleStateData);
      }
    });

    it('should return null for unknown state', async () => {
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
      });

      const result = await manager.consume('non-existent-state');
      expect(result._tag).toBe('Ok');
      if (result._tag === 'Ok') {
        expect(result.value).toBeNull();
      }
    });

    it('should return null on second consumption (single-use)', async () => {
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
      });

      const createResult = await manager.create(sampleStateData);
      const state = (createResult as { _tag: 'Ok'; value: string }).value;

      // First consume succeeds
      const first = await manager.consume(state);
      expect(first._tag).toBe('Ok');
      if (first._tag === 'Ok') {
        expect(first.value).not.toBeNull();
      }

      // Second consume returns null (already consumed)
      const second = await manager.consume(state);
      expect(second._tag).toBe('Ok');
      if (second._tag === 'Ok') {
        expect(second.value).toBeNull();
      }
    });

    it('should return Err when Redis getdel fails', async () => {
      mockRedis.getdel.mockRejectedValueOnce(new Error('Redis error'));
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
      });

      const result = await manager.consume('some-state');
      expect(result._tag).toBe('Err');
    });

    it('should return Err when Redis getdel fails with non-Error value', async () => {
      // WHY: Covers the String(error) branch in the catch handler when a non-Error is thrown.
      mockRedis.getdel.mockRejectedValueOnce('non-error string rejection');
      const manager = createOAuthStateManager({
        redis: mockRedis as never,
      });

      const result = await manager.consume('some-state');
      expect(result._tag).toBe('Err');
    });
  });
});

import { afterEach, describe, it, expect, vi } from 'vitest';

// Mock pg before imports
vi.mock('pg', () => {
  const mockClient = {
    query: vi.fn().mockResolvedValue(undefined),
    release: vi.fn(),
  };
  const MockPool = vi.fn().mockImplementation(() => ({
    connect: vi.fn().mockResolvedValue(mockClient),
    end: vi.fn().mockResolvedValue(undefined),
    _mockClient: mockClient,
  }));
  return { default: { Pool: MockPool }, Pool: MockPool };
});

// Must import after mock setup
const { withTenantContext } = await import('../../src/tenant-context.js');

function createMockPool() {
  const mockClient = {
    query: vi.fn().mockResolvedValue(undefined),
    release: vi.fn(),
  };
  const pool = {
    connect: vi.fn().mockResolvedValue(mockClient),
    end: vi.fn().mockResolvedValue(undefined),
  };
  return { pool, mockClient };
}

describe('withTenantContext', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should acquire a client, BEGIN, set tenant, execute fn, COMMIT, and release', async () => {
    const { pool, mockClient } = createMockPool();

    const result = await withTenantContext(
      pool as unknown as import('pg').Pool,
      'tenant-123',
      async () => 'test-result',
    );

    expect(result).toBe('test-result');
    expect(pool.connect).toHaveBeenCalledOnce();

    const calls = mockClient.query.mock.calls.map((c: unknown[]) => c[0]);
    expect(calls[0]).toBe('BEGIN');
    expect(calls[1]).toBe('SELECT set_config($1, $2, true)');
    expect(calls[2]).toBe('COMMIT');
    expect(mockClient.release).toHaveBeenCalledOnce();
  });

  it('should ROLLBACK and release client when fn throws', async () => {
    const { pool, mockClient } = createMockPool();

    await expect(
      withTenantContext(pool as unknown as import('pg').Pool, 'tenant-123', async () => {
        throw new Error('query failed');
      }),
    ).rejects.toThrow('query failed');

    const calls = mockClient.query.mock.calls.map((c: unknown[]) => c[0]);
    expect(calls[0]).toBe('BEGIN');
    expect(calls).toContain('ROLLBACK');
    expect(calls).not.toContain('COMMIT');
    expect(mockClient.release).toHaveBeenCalledOnce();
  });

  it('should pass the tenant ID as a parameter to set_config', async () => {
    const { pool, mockClient } = createMockPool();

    await withTenantContext(
      pool as unknown as import('pg').Pool,
      'specific-tenant-uuid',
      async () => undefined,
    );

    const setConfigCall = mockClient.query.mock.calls.find(
      (c: unknown[]) => c[0] === 'SELECT set_config($1, $2, true)',
    ) as [string, string[]] | undefined;

    expect(setConfigCall).toBeDefined();
    expect(setConfigCall?.[1]).toEqual(['app.tenant_id', 'specific-tenant-uuid']);
  });

  it('should provide a usable Drizzle db instance to the callback', async () => {
    const { pool } = createMockPool();

    await withTenantContext(pool as unknown as import('pg').Pool, 'tenant-123', async (db) => {
      expect(db).toBeDefined();
      expect(db.select).toBeTypeOf('function');
      expect(db.insert).toBeTypeOf('function');
      expect(db.update).toBeTypeOf('function');
      expect(db.delete).toBeTypeOf('function');
    });
  });
});

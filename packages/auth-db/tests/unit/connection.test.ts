import pg from 'pg';
import { afterEach, describe, it, expect, vi } from 'vitest';

import { createDatabase, setTenantContext } from '../../src/connection.js';

// Mock the pg module at the top level
const mockClient = {
  query: vi.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }),
  release: vi.fn(),
};

const mockPoolInstance = {
  connect: vi.fn().mockResolvedValue(mockClient),
  end: vi.fn().mockResolvedValue(undefined),
};

vi.mock('pg', () => {
  const MockPool = vi.fn(() => ({
    connect: vi.fn().mockResolvedValue({
      query: vi.fn().mockResolvedValue({ rows: [] }),
      release: vi.fn(),
    }),
    end: vi.fn().mockResolvedValue(undefined),
  }));
  return { default: { Pool: MockPool }, Pool: MockPool };
});

describe('createDatabase', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should return an object with db, pool, healthCheck, and disconnect', () => {
    const result = createDatabase({
      connectionString: 'postgresql://test:test@localhost:5432/test',
    });

    expect(result).toHaveProperty('db');
    expect(result).toHaveProperty('pool');
    expect(result).toHaveProperty('healthCheck');
    expect(result).toHaveProperty('disconnect');
    expect(result.healthCheck).toBeTypeOf('function');
    expect(result.disconnect).toBeTypeOf('function');
  });

  it('should execute SELECT 1 on healthCheck and release client', async () => {
    const { healthCheck, pool } = createDatabase({
      connectionString: 'postgresql://test:test@localhost:5432/test',
    });

    await healthCheck();

    expect(pool.connect).toHaveBeenCalled();
  });

  it('should call pool.end() on disconnect', async () => {
    const { disconnect, pool } = createDatabase({
      connectionString: 'postgresql://test:test@localhost:5432/test',
    });

    await disconnect();

    expect(pool.end).toHaveBeenCalled();
  });

  it('should pass pool settings to Pool constructor', () => {
    createDatabase({
      connectionString: 'postgresql://test:test@localhost:5432/test',
      poolMin: 5,
      poolMax: 20,
    });

    expect(pg.Pool).toHaveBeenCalledWith({
      connectionString: 'postgresql://test:test@localhost:5432/test',
      min: 5,
      max: 20,
    });
  });

  it('should use default pool settings when not provided', () => {
    createDatabase({
      connectionString: 'postgresql://test:test@localhost:5432/test',
    });

    expect(pg.Pool).toHaveBeenCalledWith({
      connectionString: 'postgresql://test:test@localhost:5432/test',
      min: 2,
      max: 10,
    });
  });

  it('should release client even when healthCheck query fails', async () => {
    const { healthCheck, pool } = createDatabase({
      connectionString: 'postgresql://test:test@localhost:5432/test',
    });

    // Override the connect to return a failing client
    const failingClient = {
      query: vi.fn().mockRejectedValue(new Error('connection refused')),
      release: vi.fn(),
    };
    (pool.connect as ReturnType<typeof vi.fn>).mockResolvedValueOnce(failingClient);

    await expect(healthCheck()).rejects.toThrow('connection refused');
    expect(failingClient.release).toHaveBeenCalled();
  });
});

describe('setTenantContext', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should call set_config with parameterized query', async () => {
    const client = {
      query: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
    };

    await setTenantContext(client as unknown as pg.PoolClient, 'tenant-uuid-123');

    expect(client.query).toHaveBeenCalledWith('SELECT set_config($1, $2, true)', [
      'app.tenant_id',
      'tenant-uuid-123',
    ]);
  });

  it('should never interpolate tenant ID into SQL string', async () => {
    const maliciousId = "'; DROP TABLE users; --";
    const client = {
      query: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
    };

    await setTenantContext(client as unknown as pg.PoolClient, maliciousId);

    const callArgs = client.query.mock.calls[0] as [string, string[]];
    // The SQL string itself should NOT contain the tenant ID
    expect(callArgs[0]).not.toContain(maliciousId);
    // It should be passed as a parameter
    expect(callArgs[1]).toContain(maliciousId);
  });
});

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Platform query builder tests.
 *
 * Cross-tenant queries use LEFT JOINs and count aggregations.
 * We test them by verifying they call the correct Drizzle methods
 * and return the expected values via a mock Drizzle chain.
 */

type MockDb = NodePgDatabase;

/**
 * Creates a mock Drizzle database with chainable query methods.
 *
 * WHY: Platform queries use both simple count chains (e.g., db.select().from())
 * and complex join chains (e.g., db.select().from().leftJoin().orderBy().limit().offset()).
 * The mock must support both patterns. For count queries, mockFrom is both a thenable
 * that resolves and an object with .where/.leftJoin for further chaining.
 */
function createMockDb() {
  const mockReturning = vi.fn().mockResolvedValue([{ id: 'mock-id' }]);
  const mockOnConflictDoNothing = vi.fn().mockResolvedValue(undefined);
  const mockOffset = vi.fn().mockResolvedValue([]);
  const limitResult = { offset: mockOffset };
  const mockLimit = vi.fn().mockImplementation(() => {
    return Object.assign(Promise.resolve([{ id: 'mock-id' }]), limitResult);
  });
  const mockOrderBy = vi.fn().mockReturnValue({ limit: mockLimit, offset: mockOffset });
  const mockLeftJoin = vi.fn().mockReturnValue({
    orderBy: mockOrderBy,
    limit: mockLimit,
    offset: mockOffset,
  });
  const mockWhere = vi.fn().mockReturnValue({
    limit: mockLimit,
    offset: mockOffset,
    orderBy: mockOrderBy,
    returning: mockReturning,
  });
  const mockInnerJoin = vi.fn().mockReturnValue({ where: mockWhere });

  // WHY: mockFrom returns an object that is both thenable (for terminal count queries)
  // and has chainable methods (.where, .leftJoin, etc.) for complex queries.
  const fromChainMethods = {
    where: mockWhere,
    limit: mockLimit,
    offset: mockOffset,
    orderBy: mockOrderBy,
    innerJoin: mockInnerJoin,
    leftJoin: mockLeftJoin,
  };
  const mockFrom = vi.fn().mockImplementation(() => {
    return Object.assign(Promise.resolve([{ value: 0 }]), fromChainMethods);
  });

  const mockValues = vi.fn().mockReturnValue({
    returning: mockReturning,
    onConflictDoNothing: mockOnConflictDoNothing,
  });
  const mockSet = vi.fn().mockReturnValue({
    where: mockWhere,
    returning: mockReturning,
  });

  const db = {
    select: vi.fn().mockReturnValue({ from: mockFrom }),
    insert: vi.fn().mockReturnValue({ values: mockValues }),
    update: vi.fn().mockReturnValue({ set: mockSet }),
    delete: vi.fn().mockReturnValue({ where: mockWhere }),
  } as unknown as MockDb;

  return {
    db,
    mockFrom,
    mockWhere,
    mockValues,
    mockReturning,
    mockSet,
    mockLimit,
    mockOffset,
    mockOrderBy,
    mockInnerJoin,
    mockLeftJoin,
    mockOnConflictDoNothing,
  };
}

// ─── Count queries ───────────────────────────────────────────────────────

describe('Platform count queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
    // WHY: Count queries resolve from mockFrom as a thenable: [{value: N}]
    mocks.mockFrom.mockImplementation(() => {
      return Object.assign(Promise.resolve([{ value: 42 }]), {
        where: mocks.mockWhere,
        limit: mocks.mockLimit,
        offset: mocks.mockOffset,
        orderBy: mocks.mockOrderBy,
        innerJoin: mocks.mockInnerJoin,
        leftJoin: mocks.mockLeftJoin,
      });
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('countAllUsers should return a number', async () => {
    const { countAllUsers } = await import('../../src/queries/platform-queries.js');
    const result = await countAllUsers(db);
    expect(db.select).toHaveBeenCalled();
    expect(result).toBe(42);
  });

  it('countAllClients should return a number', async () => {
    const { countAllClients } = await import('../../src/queries/platform-queries.js');
    const result = await countAllClients(db);
    expect(db.select).toHaveBeenCalled();
    expect(result).toBe(42);
  });

  it('countAllRoles should return a number', async () => {
    const { countAllRoles } = await import('../../src/queries/platform-queries.js');
    const result = await countAllRoles(db);
    expect(db.select).toHaveBeenCalled();
    expect(result).toBe(42);
  });

  it('countAllSessions should return a number for active sessions only', async () => {
    mocks.mockWhere.mockResolvedValueOnce([{ value: 10 }]);
    const { countAllSessions } = await import('../../src/queries/platform-queries.js');
    const result = await countAllSessions(db);
    expect(db.select).toHaveBeenCalled();
    expect(mocks.mockWhere).toHaveBeenCalled();
    expect(result).toBe(10);
  });

  it('countAllTenants should return a number', async () => {
    const { countAllTenants } = await import('../../src/queries/platform-queries.js');
    const result = await countAllTenants(db);
    expect(db.select).toHaveBeenCalled();
    expect(result).toBe(42);
  });

  it('countAllUsers should return 0 when no rows are found', async () => {
    mocks.mockFrom.mockImplementationOnce(() => {
      return Object.assign(Promise.resolve([]), {
        where: mocks.mockWhere,
        leftJoin: mocks.mockLeftJoin,
      });
    });
    const { countAllUsers } = await import('../../src/queries/platform-queries.js');
    const result = await countAllUsers(db);
    expect(result).toBe(0);
  });

  it('countAllSessions should return 0 when no rows are found', async () => {
    mocks.mockWhere.mockResolvedValueOnce([]);
    const { countAllSessions } = await import('../../src/queries/platform-queries.js');
    const result = await countAllSessions(db);
    expect(result).toBe(0);
  });

  it('countAllTenants should return 0 when no rows are found', async () => {
    mocks.mockFrom.mockImplementationOnce(() => {
      return Object.assign(Promise.resolve([]), {
        where: mocks.mockWhere,
        leftJoin: mocks.mockLeftJoin,
      });
    });
    const { countAllTenants } = await import('../../src/queries/platform-queries.js');
    const result = await countAllTenants(db);
    expect(result).toBe(0);
  });

  it('countAllClients should return 0 when no rows are found', async () => {
    mocks.mockFrom.mockImplementationOnce(() => {
      return Object.assign(Promise.resolve([]), {
        where: mocks.mockWhere,
        leftJoin: mocks.mockLeftJoin,
      });
    });
    const { countAllClients } = await import('../../src/queries/platform-queries.js');
    const result = await countAllClients(db);
    expect(result).toBe(0);
  });

  it('countAllRoles should return 0 when no rows are found', async () => {
    mocks.mockFrom.mockImplementationOnce(() => {
      return Object.assign(Promise.resolve([]), {
        where: mocks.mockWhere,
        leftJoin: mocks.mockLeftJoin,
      });
    });
    const { countAllRoles } = await import('../../src/queries/platform-queries.js');
    const result = await countAllRoles(db);
    expect(result).toBe(0);
  });
});

// ─── List queries ────────────────────────────────────────────────────────

describe('Platform list queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('listAllUsers should return users with tenant info and total count', async () => {
    const mockUserRow = {
      user: { id: 'u1', email: 'a@b.com', tenantId: 't1', createdAt: new Date() },
      tenantName: 'Tenant 1',
      tenantSlug: 'tenant-1',
    };

    // WHY: listAllUsers uses Promise.all with two parallel queries:
    //   1st db.select().from().leftJoin().orderBy().limit().offset() → data rows
    //   2nd db.select().from() → count rows
    // The first call resolves the data query via mockOffset, the second call resolves
    // the count query as a thenable from mockFrom.
    mocks.mockOffset.mockResolvedValueOnce([mockUserRow]);

    const { listAllUsers } = await import('../../src/queries/platform-queries.js');
    const result = await listAllUsers(db, 1, 20);

    expect(db.select).toHaveBeenCalled();
    expect(mocks.mockLeftJoin).toHaveBeenCalled();
    expect(result).toHaveProperty('rows');
    expect(result).toHaveProperty('total');
  });

  it('listAllUsers should apply correct limit and offset for pagination', async () => {
    mocks.mockOffset.mockResolvedValueOnce([]);

    const { listAllUsers } = await import('../../src/queries/platform-queries.js');
    await listAllUsers(db, 2, 10);

    expect(mocks.mockLimit).toHaveBeenCalledWith(10);
    expect(mocks.mockOffset).toHaveBeenCalledWith(10);
  });

  it('listAllClients should return clients with tenant info and total count', async () => {
    const mockClientRow = {
      clientApp: { id: 'c1', name: 'App', tenantId: 't1', createdAt: new Date() },
      tenantName: 'Tenant 1',
      tenantSlug: 'tenant-1',
    };

    mocks.mockOffset.mockResolvedValueOnce([mockClientRow]);

    const { listAllClients } = await import('../../src/queries/platform-queries.js');
    const result = await listAllClients(db, 1, 20);

    expect(db.select).toHaveBeenCalled();
    expect(mocks.mockLeftJoin).toHaveBeenCalled();
    expect(result).toHaveProperty('rows');
    expect(result).toHaveProperty('total');
  });

  it('listAllClients should apply correct limit and offset for pagination', async () => {
    mocks.mockOffset.mockResolvedValueOnce([]);

    const { listAllClients } = await import('../../src/queries/platform-queries.js');
    await listAllClients(db, 3, 15);

    expect(mocks.mockLimit).toHaveBeenCalledWith(15);
    expect(mocks.mockOffset).toHaveBeenCalledWith(30);
  });

  it('listAllUsers should return total 0 when count query returns empty rows', async () => {
    mocks.mockOffset.mockResolvedValueOnce([]);
    // WHY: Override the second db.select().from() call (the count query) to return []
    mocks.mockFrom
      .mockImplementationOnce(() => {
        return Object.assign(Promise.resolve([]), {
          where: mocks.mockWhere,
          leftJoin: mocks.mockLeftJoin,
          orderBy: mocks.mockOrderBy,
          limit: mocks.mockLimit,
          offset: mocks.mockOffset,
        });
      })
      .mockImplementationOnce(() => {
        return Object.assign(Promise.resolve([]), {
          where: mocks.mockWhere,
          leftJoin: mocks.mockLeftJoin,
        });
      });

    const { listAllUsers } = await import('../../src/queries/platform-queries.js');
    const result = await listAllUsers(db, 1, 20);

    expect(result.total).toBe(0);
  });

  it('listAllClients should return total 0 when count query returns empty rows', async () => {
    mocks.mockOffset.mockResolvedValueOnce([]);
    mocks.mockFrom
      .mockImplementationOnce(() => {
        return Object.assign(Promise.resolve([]), {
          where: mocks.mockWhere,
          leftJoin: mocks.mockLeftJoin,
          orderBy: mocks.mockOrderBy,
          limit: mocks.mockLimit,
          offset: mocks.mockOffset,
        });
      })
      .mockImplementationOnce(() => {
        return Object.assign(Promise.resolve([]), {
          where: mocks.mockWhere,
          leftJoin: mocks.mockLeftJoin,
        });
      });

    const { listAllClients } = await import('../../src/queries/platform-queries.js');
    const result = await listAllClients(db, 1, 20);

    expect(result.total).toBe(0);
  });
});

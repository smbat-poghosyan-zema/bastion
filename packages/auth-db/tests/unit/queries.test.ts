import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Query builder tests.
 *
 * Since query builders are thin wrappers around Drizzle's query API,
 * we test them by verifying they call the correct Drizzle methods
 * and return the expected values via a mock Drizzle chain.
 */

type MockDb = NodePgDatabase;

function createMockDb() {
  const mockReturning = vi.fn().mockResolvedValue([{ id: 'mock-id' }]);
  const mockOnConflictDoNothing = vi.fn().mockResolvedValue(undefined);
  const mockOffset = vi.fn().mockResolvedValue([]);
  // mockLimit returns an object with offset (for chaining) AND is a thenable (for terminal calls)
  const limitResult = { offset: mockOffset };
  const mockLimit = vi.fn().mockImplementation(() => {
    // Return a thenable object that also has .offset
    return Object.assign(Promise.resolve([{ id: 'mock-id' }]), limitResult);
  });
  const mockOrderBy = vi.fn().mockReturnValue({ limit: mockLimit, offset: mockOffset });
  const mockWhere = vi.fn().mockReturnValue({
    limit: mockLimit,
    offset: mockOffset,
    orderBy: mockOrderBy,
    returning: mockReturning,
  });
  const mockInnerJoin = vi.fn().mockReturnValue({ where: mockWhere });
  const mockFrom = vi.fn().mockReturnValue({
    where: mockWhere,
    limit: mockLimit,
    offset: mockOffset,
    orderBy: mockOrderBy,
    innerJoin: mockInnerJoin,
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
    mockOnConflictDoNothing,
  };
}

// ─── Tenant queries ─────────────────────────────────────────────────────

describe('Tenant queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('findTenantById should select from tenants with id filter', async () => {
    const { findTenantById } = await import('../../src/queries/tenant-queries.js');
    const result = await findTenantById(db, 'tid');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('findTenantById should return undefined when no row found', async () => {
    mocks.mockLimit.mockResolvedValueOnce([]);
    const { findTenantById } = await import('../../src/queries/tenant-queries.js');
    const result = await findTenantById(db, 'nonexistent');
    expect(result).toBeUndefined();
  });

  it('findTenantBySlug should select from tenants with slug filter', async () => {
    const { findTenantBySlug } = await import('../../src/queries/tenant-queries.js');
    const result = await findTenantBySlug(db, 'my-slug');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('insertTenant should insert and return the new row', async () => {
    const { insertTenant } = await import('../../src/queries/tenant-queries.js');
    const result = await insertTenant(db, { name: 'T', slug: 's' });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('updateTenant should update and return the updated row', async () => {
    const { updateTenant } = await import('../../src/queries/tenant-queries.js');
    const result = await updateTenant(db, 't1', { name: 'U' });
    expect(db.update).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('deleteTenant should delete and return the deleted row', async () => {
    const { deleteTenant } = await import('../../src/queries/tenant-queries.js');
    const result = await deleteTenant(db, 't1');
    expect(db.delete).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('listTenants should apply limit and offset', async () => {
    const { listTenants } = await import('../../src/queries/tenant-queries.js');
    await listTenants(db, 20, 0);
    expect(db.select).toHaveBeenCalled();
    expect(mocks.mockLimit).toHaveBeenCalledWith(20);
    expect(mocks.mockOffset).toHaveBeenCalledWith(0);
  });
});

// ─── User queries ───────────────────────────────────────────────────────

describe('User queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('findUserById should select by id', async () => {
    const { findUserById } = await import('../../src/queries/user-queries.js');
    const result = await findUserById(db, 'uid');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('findUserByEmail should filter by tenantId and email', async () => {
    const { findUserByEmail } = await import('../../src/queries/user-queries.js');
    const result = await findUserByEmail(db, 't1', 'a@b.com');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('insertUser should insert and return the new row', async () => {
    const { insertUser } = await import('../../src/queries/user-queries.js');
    const result = await insertUser(db, { email: 'a@b.com', displayName: 'A', tenantId: 't1' });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('updateUser should update and return the updated row', async () => {
    const { updateUser } = await import('../../src/queries/user-queries.js');
    const result = await updateUser(db, 'u1', { displayName: 'B' });
    expect(db.update).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('deleteUser should delete and return the deleted row', async () => {
    const { deleteUser } = await import('../../src/queries/user-queries.js');
    const result = await deleteUser(db, 'u1');
    expect(db.delete).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('listUsersByTenant should apply limit and offset', async () => {
    const { listUsersByTenant } = await import('../../src/queries/user-queries.js');
    await listUsersByTenant(db, 't1', 20, 0);
    expect(db.select).toHaveBeenCalled();
    expect(mocks.mockLimit).toHaveBeenCalledWith(20);
    expect(mocks.mockOffset).toHaveBeenCalledWith(0);
  });

  it('countUsersByTenant should return the count', async () => {
    mocks.mockFrom.mockImplementationOnce(() => {
      return Object.assign(Promise.resolve([{ value: 5 }]), {
        where: mocks.mockWhere,
      });
    });
    mocks.mockWhere.mockResolvedValueOnce([{ value: 5 }]);
    const { countUsersByTenant } = await import('../../src/queries/user-queries.js');
    const result = await countUsersByTenant(db, 't1');
    expect(db.select).toHaveBeenCalled();
    expect(result).toBe(5);
  });

  it('countUsersByTenant should return 0 when no rows found', async () => {
    mocks.mockFrom.mockImplementationOnce(() => {
      return Object.assign(Promise.resolve([]), {
        where: mocks.mockWhere,
      });
    });
    mocks.mockWhere.mockResolvedValueOnce([]);
    const { countUsersByTenant } = await import('../../src/queries/user-queries.js');
    const result = await countUsersByTenant(db, 't1');
    expect(result).toBe(0);
  });
});

// ─── Session queries ────────────────────────────────────────────────────

describe('Session queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('findSessionById should select by id', async () => {
    const { findSessionById } = await import('../../src/queries/session-queries.js');
    const result = await findSessionById(db, 'sid');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('findActiveSessionsByUser should filter by userId and expiresAt', async () => {
    mocks.mockWhere.mockResolvedValueOnce([{ id: 's1' }, { id: 's2' }]);
    const { findActiveSessionsByUser } = await import('../../src/queries/session-queries.js');
    const result = await findActiveSessionsByUser(db, 'uid');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual([{ id: 's1' }, { id: 's2' }]);
  });

  it('insertSession should insert and return the new row', async () => {
    const { insertSession } = await import('../../src/queries/session-queries.js');
    const result = await insertSession(db, {
      userId: 'u1',
      tenantId: 't1',
      ipAddress: '127.0.0.1',
      userAgent: 'test',
      expiresAt: new Date(),
    });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('updateSession should update and return the updated row', async () => {
    const { updateSession } = await import('../../src/queries/session-queries.js');
    const result = await updateSession(db, 's1', { lastActiveAt: new Date() });
    expect(db.update).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('deleteSession should delete and return the deleted row', async () => {
    const { deleteSession } = await import('../../src/queries/session-queries.js');
    const result = await deleteSession(db, 's1');
    expect(db.delete).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('deleteAllSessionsByUser should return count of deleted sessions', async () => {
    mocks.mockReturning.mockResolvedValueOnce([{ id: 's1' }, { id: 's2' }]);
    const { deleteAllSessionsByUser } = await import('../../src/queries/session-queries.js');
    const count = await deleteAllSessionsByUser(db, 'u1');
    expect(db.delete).toHaveBeenCalled();
    expect(count).toBe(2);
  });
});

// ─── Refresh token queries ──────────────────────────────────────────────

describe('Refresh token queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('findRefreshTokenById should select by id', async () => {
    const { findRefreshTokenById } = await import('../../src/queries/refresh-token-queries.js');
    const result = await findRefreshTokenById(db, 'rtid');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('findRefreshTokenByHash should filter by hash and non-revoked', async () => {
    const { findRefreshTokenByHash } = await import('../../src/queries/refresh-token-queries.js');
    const result = await findRefreshTokenByHash(db, 'hash123');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('insertRefreshToken should insert and return the new row', async () => {
    const { insertRefreshToken } = await import('../../src/queries/refresh-token-queries.js');
    const result = await insertRefreshToken(db, {
      userId: 'u1',
      tenantId: 't1',
      clientId: 'c1',
      familyId: 'f1',
      tokenHash: 'hash',
      expiresAt: new Date(),
    });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('revokeRefreshToken should set revokedAt and revokeReason', async () => {
    mocks.mockReturning.mockResolvedValueOnce([{ id: 'rt1', revokeReason: 'logout' }]);
    const { revokeRefreshToken } = await import('../../src/queries/refresh-token-queries.js');
    const result = await revokeRefreshToken(db, 'rt1', 'logout');
    expect(db.update).toHaveBeenCalled();
    expect(result).toHaveProperty('revokeReason', 'logout');
  });

  it('revokeTokenFamily should return count of revoked tokens', async () => {
    mocks.mockReturning.mockResolvedValueOnce([{ id: '1' }, { id: '2' }, { id: '3' }]);
    const { revokeTokenFamily } = await import('../../src/queries/refresh-token-queries.js');
    const count = await revokeTokenFamily(db, 'family-1', 'reuse_detected');
    expect(count).toBe(3);
  });

  it('revokeAllTokensByUser should return count of revoked tokens', async () => {
    mocks.mockReturning.mockResolvedValueOnce([{ id: '1' }]);
    const { revokeAllTokensByUser } = await import('../../src/queries/refresh-token-queries.js');
    const count = await revokeAllTokensByUser(db, 'u1', 'admin');
    expect(count).toBe(1);
  });
});

// ─── Client app queries ─────────────────────────────────────────────────

describe('Client app queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('findClientAppById should select by id', async () => {
    const { findClientAppById } = await import('../../src/queries/client-app-queries.js');
    const result = await findClientAppById(db, 'cid');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('findClientAppsByTenant should select all by tenantId', async () => {
    mocks.mockWhere.mockResolvedValueOnce([{ id: 'c1' }, { id: 'c2' }]);
    const { findClientAppsByTenant } = await import('../../src/queries/client-app-queries.js');
    const result = await findClientAppsByTenant(db, 't1');
    expect(result).toHaveLength(2);
  });

  it('findClientAppByTenantAndId should filter by both tenant and id', async () => {
    const { findClientAppByTenantAndId } = await import('../../src/queries/client-app-queries.js');
    const result = await findClientAppByTenantAndId(db, 't1', 'c1');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('insertClientApp should insert and return the new row', async () => {
    const { insertClientApp } = await import('../../src/queries/client-app-queries.js');
    const result = await insertClientApp(db, {
      name: 'App',
      type: 'web',
      redirectUris: ['http://localhost'],
      allowedScopes: ['openid'],
      tenantId: 't1',
    });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('updateClientApp should update and return the updated row', async () => {
    const { updateClientApp } = await import('../../src/queries/client-app-queries.js');
    const result = await updateClientApp(db, 'c1', { name: 'Updated' });
    expect(db.update).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('deleteClientApp should delete and return the deleted row', async () => {
    const { deleteClientApp } = await import('../../src/queries/client-app-queries.js');
    const result = await deleteClientApp(db, 'c1');
    expect(db.delete).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });
});

// ─── Audit log queries ──────────────────────────────────────────────────

describe('Audit log queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('insertAuditLog should insert and return the new row', async () => {
    const { insertAuditLog } = await import('../../src/queries/audit-log-queries.js');
    const result = await insertAuditLog(db, {
      tenantId: 't1',
      action: 'user.signed_in',
      resource: 'session',
      outcome: 'success',
      ipAddress: '127.0.0.1',
      userAgent: 'test',
    });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('listAuditLogsByTenant should order by timestamp desc with pagination', async () => {
    const { listAuditLogsByTenant } = await import('../../src/queries/audit-log-queries.js');
    await listAuditLogsByTenant(db, 't1', 50, 10);
    expect(db.select).toHaveBeenCalled();
    expect(mocks.mockOrderBy).toHaveBeenCalled();
    expect(mocks.mockLimit).toHaveBeenCalledWith(50);
    expect(mocks.mockOffset).toHaveBeenCalledWith(10);
  });

  it('listAuditLogsByUser should filter by tenant and user with pagination', async () => {
    const { listAuditLogsByUser } = await import('../../src/queries/audit-log-queries.js');
    await listAuditLogsByUser(db, 't1', 'u1', 20, 0);
    expect(db.select).toHaveBeenCalled();
    expect(mocks.mockOrderBy).toHaveBeenCalled();
    expect(mocks.mockLimit).toHaveBeenCalledWith(20);
    expect(mocks.mockOffset).toHaveBeenCalledWith(0);
  });
});

// ─── Credential queries ─────────────────────────────────────────────────

describe('Credential queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('findCredentialById should select by id', async () => {
    const { findCredentialById } = await import('../../src/queries/credential-queries.js');
    const result = await findCredentialById(db, 'cred1');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('findCredentialsByUserAndType should filter by user and type', async () => {
    mocks.mockWhere.mockResolvedValueOnce([{ id: 'c1', type: 'password' }]);
    const { findCredentialsByUserAndType } =
      await import('../../src/queries/credential-queries.js');
    const result = await findCredentialsByUserAndType(db, 'u1', 'password');
    expect(result).toEqual([{ id: 'c1', type: 'password' }]);
  });

  it('insertCredential should insert and return the new row', async () => {
    const { insertCredential } = await import('../../src/queries/credential-queries.js');
    const result = await insertCredential(db, {
      userId: 'u1',
      type: 'password',
      data: { hash: 'h' },
    });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('updateCredential should update and return the updated row', async () => {
    const { updateCredential } = await import('../../src/queries/credential-queries.js');
    const result = await updateCredential(db, 'c1', { lastUsedAt: new Date() });
    expect(db.update).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('deleteCredential should delete and return the deleted row', async () => {
    const { deleteCredential } = await import('../../src/queries/credential-queries.js');
    const result = await deleteCredential(db, 'c1');
    expect(db.delete).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });
});

// ─── Role queries ───────────────────────────────────────────────────────

describe('Role queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('findRoleById should select by id', async () => {
    const { findRoleById } = await import('../../src/queries/role-queries.js');
    const result = await findRoleById(db, 'r1');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('findRolesByTenant should select all by tenantId', async () => {
    mocks.mockWhere.mockResolvedValueOnce([{ id: 'r1' }, { id: 'r2' }]);
    const { findRolesByTenant } = await import('../../src/queries/role-queries.js');
    const result = await findRolesByTenant(db, 't1');
    expect(result).toEqual([{ id: 'r1' }, { id: 'r2' }]);
  });

  it('insertRole should insert and return the new row', async () => {
    const { insertRole } = await import('../../src/queries/role-queries.js');
    const result = await insertRole(db, { tenantId: 't1', name: 'admin' });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('updateRole should update and return the updated row', async () => {
    const { updateRole } = await import('../../src/queries/role-queries.js');
    const result = await updateRole(db, 'r1', { name: 'updated' });
    expect(db.update).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('deleteRole should delete and return the deleted row', async () => {
    const { deleteRole } = await import('../../src/queries/role-queries.js');
    const result = await deleteRole(db, 'r1');
    expect(db.delete).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('assignRoleToUser should call insert with onConflictDoNothing', async () => {
    const { assignRoleToUser } = await import('../../src/queries/role-queries.js');
    await assignRoleToUser(db, 'u1', 'r1');
    expect(db.insert).toHaveBeenCalled();
    expect(mocks.mockOnConflictDoNothing).toHaveBeenCalled();
  });

  it('removeRoleFromUser should call delete with correct filters', async () => {
    const { removeRoleFromUser } = await import('../../src/queries/role-queries.js');
    await removeRoleFromUser(db, 'u1', 'r1');
    expect(db.delete).toHaveBeenCalled();
  });

  it('findRolesByUser should join userRoles with roles', async () => {
    mocks.mockWhere.mockResolvedValueOnce([{ role: { id: 'r1', name: 'admin' } }]);
    const { findRolesByUser } = await import('../../src/queries/role-queries.js');
    const result = await findRolesByUser(db, 'u1');
    expect(db.select).toHaveBeenCalled();
    expect(mocks.mockInnerJoin).toHaveBeenCalled();
    expect(result).toEqual([{ role: { id: 'r1', name: 'admin' } }]);
  });

  it('assignPermissionToRole should call insert with onConflictDoNothing', async () => {
    const { assignPermissionToRole } = await import('../../src/queries/role-queries.js');
    await assignPermissionToRole(db, 'r1', 'p1');
    expect(db.insert).toHaveBeenCalled();
    expect(mocks.mockOnConflictDoNothing).toHaveBeenCalled();
  });

  it('removePermissionFromRole should call delete with correct filters', async () => {
    const { removePermissionFromRole } = await import('../../src/queries/role-queries.js');
    await removePermissionFromRole(db, 'r1', 'p1');
    expect(db.delete).toHaveBeenCalled();
  });

  it('findPermissionsByRole should join rolePermissions with permissions', async () => {
    mocks.mockWhere.mockResolvedValueOnce([{ permission: { id: 'p1' } }]);
    const { findPermissionsByRole } = await import('../../src/queries/role-queries.js');
    const result = await findPermissionsByRole(db, 'r1');
    expect(db.select).toHaveBeenCalled();
    expect(mocks.mockInnerJoin).toHaveBeenCalled();
    expect(result).toEqual([{ permission: { id: 'p1' } }]);
  });

  it('insertPermission should insert and return the new row', async () => {
    const { insertPermission } = await import('../../src/queries/role-queries.js');
    const result = await insertPermission(db, {
      name: 'users:read',
      resource: 'users',
      action: 'read',
    });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });
});

// ─── Federated identity queries ─────────────────────────────────────────

describe('Federated identity queries', () => {
  let mocks: ReturnType<typeof createMockDb>;
  let db: MockDb;

  beforeEach(() => {
    mocks = createMockDb();
    db = mocks.db;
  });
  afterEach(() => vi.restoreAllMocks());

  it('findFederatedIdentityByProviderSubject should select by tenant, provider, and subject', async () => {
    const { findFederatedIdentityByProviderSubject } = await import(
      '../../src/queries/federated-identity-queries.js'
    );
    const result = await findFederatedIdentityByProviderSubject(
      db,
      'tenant-1',
      'google',
      'sub-123',
    );
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('findFederatedIdentityByProviderSubject should return undefined when not found', async () => {
    mocks.mockLimit.mockResolvedValueOnce([]);
    const { findFederatedIdentityByProviderSubject } = await import(
      '../../src/queries/federated-identity-queries.js'
    );
    const result = await findFederatedIdentityByProviderSubject(
      db,
      'tenant-1',
      'google',
      'unknown-sub',
    );
    expect(result).toBeUndefined();
  });

  it('findFederatedIdentitiesByEmail should filter by tenant and email', async () => {
    mocks.mockWhere.mockResolvedValueOnce([{ id: 'fi-1' }, { id: 'fi-2' }]);
    const { findFederatedIdentitiesByEmail } = await import(
      '../../src/queries/federated-identity-queries.js'
    );
    const result = await findFederatedIdentitiesByEmail(db, 'tenant-1', 'user@example.com');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual([{ id: 'fi-1' }, { id: 'fi-2' }]);
  });

  it('findFederatedIdentitiesByUser should filter by userId', async () => {
    mocks.mockWhere.mockResolvedValueOnce([{ id: 'fi-1' }]);
    const { findFederatedIdentitiesByUser } = await import(
      '../../src/queries/federated-identity-queries.js'
    );
    const result = await findFederatedIdentitiesByUser(db, 'user-1');
    expect(db.select).toHaveBeenCalled();
    expect(result).toEqual([{ id: 'fi-1' }]);
  });

  it('insertFederatedIdentity should insert and return the new row', async () => {
    const { insertFederatedIdentity } = await import(
      '../../src/queries/federated-identity-queries.js'
    );
    const result = await insertFederatedIdentity(db, {
      userId: 'user-1',
      tenantId: 'tenant-1',
      provider: 'google',
      providerSubjectId: 'sub-123',
    });
    expect(db.insert).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('updateFederatedIdentity should update and return the updated row', async () => {
    const { updateFederatedIdentity } = await import(
      '../../src/queries/federated-identity-queries.js'
    );
    const result = await updateFederatedIdentity(db, 'fi-1', { lastUsedAt: new Date() });
    expect(db.update).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('updateFederatedIdentity should return undefined when not found', async () => {
    mocks.mockReturning.mockResolvedValueOnce([]);
    const { updateFederatedIdentity } = await import(
      '../../src/queries/federated-identity-queries.js'
    );
    const result = await updateFederatedIdentity(db, 'nonexistent', { lastUsedAt: new Date() });
    expect(result).toBeUndefined();
  });

  it('deleteFederatedIdentity should delete and return the deleted row', async () => {
    const { deleteFederatedIdentity } = await import(
      '../../src/queries/federated-identity-queries.js'
    );
    const result = await deleteFederatedIdentity(db, 'fi-1');
    expect(db.delete).toHaveBeenCalled();
    expect(result).toEqual({ id: 'mock-id' });
  });

  it('deleteFederatedIdentity should return undefined when not found', async () => {
    mocks.mockReturning.mockResolvedValueOnce([]);
    const { deleteFederatedIdentity } = await import(
      '../../src/queries/federated-identity-queries.js'
    );
    const result = await deleteFederatedIdentity(db, 'nonexistent');
    expect(result).toBeUndefined();
  });
});

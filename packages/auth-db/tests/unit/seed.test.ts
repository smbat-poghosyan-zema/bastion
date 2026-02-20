import { describe, it, expect, vi, afterEach } from 'vitest';

import { devSeed, SEED_IDS } from '../../src/seeds/dev-seed.js';

describe('devSeed', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should be a function', () => {
    expect(devSeed).toBeTypeOf('function');
  });

  it('should call insert on all required tables', async () => {
    const mockReturning = vi.fn().mockResolvedValue([{ id: 'mock' }]);
    const mockValues = vi.fn().mockReturnValue({
      returning: mockReturning,
    });
    const mockDb = {
      insert: vi.fn().mockReturnValue({ values: mockValues }),
    };

    await devSeed(mockDb as unknown as import('drizzle-orm/node-postgres').NodePgDatabase);

    // Should insert into: tenants, users, credentials, clientApps, permissions,
    // roles, rolePermissions, userRoles, sessions, auditLogs = 10 inserts
    expect(mockDb.insert).toHaveBeenCalledTimes(10);
  });
});

describe('SEED_IDS', () => {
  it('should have all required seed IDs', () => {
    expect(Object.keys(SEED_IDS)).toEqual([
      'tenant',
      'adminUser',
      'regularUser',
      'webClient',
      'adminRole',
      'userRole',
      'readPermission',
      'writePermission',
      'managePermission',
      'session',
    ]);
  });

  it('should have valid UUID-like values', () => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    for (const value of Object.values(SEED_IDS)) {
      expect(value).toMatch(uuidRegex);
    }
  });
});

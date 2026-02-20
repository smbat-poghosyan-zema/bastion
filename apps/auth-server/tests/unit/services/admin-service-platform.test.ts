import { describe, it, expect, beforeEach, vi } from 'vitest';

import { createAdminService } from '../../../src/services/admin-service.js';

import type { AdminService } from '../../../src/services/admin-service.js';

vi.mock('@bastion/auth-db', () => ({
  findUserById: vi.fn(),
  findUserByEmail: vi.fn(),
  insertUser: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
  listUsersByTenant: vi.fn(),
  findTenantById: vi.fn(),
  findTenantBySlug: vi.fn(),
  insertTenant: vi.fn(),
  updateTenant: vi.fn(),
  deleteTenant: vi.fn(),
  listTenants: vi.fn(),
  findClientAppById: vi.fn(),
  findClientAppsByTenant: vi.fn(),
  insertClientApp: vi.fn(),
  updateClientApp: vi.fn(),
  deleteClientApp: vi.fn(),
  findRoleById: vi.fn(),
  findRolesByTenant: vi.fn(),
  insertRole: vi.fn(),
  updateRole: vi.fn(),
  deleteRole: vi.fn(),
  assignRoleToUser: vi.fn(),
  removeRoleFromUser: vi.fn(),
  findRolesByUser: vi.fn(),
  insertPermission: vi.fn(),
  insertCredential: vi.fn(),
  insertAuditLog: vi.fn(),
  deleteAllSessionsByUser: vi.fn(),
  revokeAllTokensByUser: vi.fn(),
  countAllUsers: vi.fn(),
  countAllClients: vi.fn(),
  countAllRoles: vi.fn(),
  countAllSessions: vi.fn(),
  countAllTenants: vi.fn(),
  listAllUsers: vi.fn(),
  listAllClients: vi.fn(),
  findClientWithTenant: vi.fn(),
}));

const authDb = await import('@bastion/auth-db');
const countAllUsers = vi.mocked(authDb.countAllUsers);
const countAllClients = vi.mocked(authDb.countAllClients);
const countAllRoles = vi.mocked(authDb.countAllRoles);
const countAllSessions = vi.mocked(authDb.countAllSessions);
const countAllTenants = vi.mocked(authDb.countAllTenants);
const listAllUsers = vi.mocked(authDb.listAllUsers);
const listAllClients = vi.mocked(authDb.listAllClients);
const findClientWithTenant = vi.mocked(authDb.findClientWithTenant);

function createMockDeps() {
  return {
    db: {} as never,
    passwordService: {
      hashPassword: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: 'hashed-password' }),
      verifyPassword: vi.fn(),
      needsRehash: vi.fn(),
      validatePolicy: vi.fn(),
      checkBreach: vi.fn(),
    },
    authzClient: {
      check: vi.fn().mockResolvedValue(true),
      batchCheck: vi.fn(),
      listObjects: vi.fn(),
      listRelations: vi.fn(),
      writeTuple: vi.fn().mockResolvedValue(undefined),
      deleteTuple: vi.fn().mockResolvedValue(undefined),
      writeModel: vi.fn(),
      initializeStore: vi.fn(),
    },
  };
}

describe('AdminService — Platform', () => {
  let deps: ReturnType<typeof createMockDeps>;
  let adminService: AdminService;

  beforeEach(() => {
    vi.clearAllMocks();
    deps = createMockDeps();
    adminService = createAdminService(deps);
  });

  // ─── getPlatformStats ──────────────────────────────────────────────────

  describe('getPlatformStats', () => {
    it('should call all count queries in parallel and return combined stats', async () => {
      countAllUsers.mockResolvedValue(100);
      countAllClients.mockResolvedValue(25);
      countAllRoles.mockResolvedValue(10);
      countAllSessions.mockResolvedValue(50);
      countAllTenants.mockResolvedValue(5);

      const result = await adminService.getPlatformStats();

      expect(countAllUsers).toHaveBeenCalled();
      expect(countAllClients).toHaveBeenCalled();
      expect(countAllRoles).toHaveBeenCalled();
      expect(countAllSessions).toHaveBeenCalled();
      expect(countAllTenants).toHaveBeenCalled();

      expect(result).toEqual({
        totalUsers: 100,
        totalClients: 25,
        totalRoles: 10,
        totalSessions: 50,
        totalTenants: 5,
      });
    });

    it('should return zeroes when no data exists', async () => {
      countAllUsers.mockResolvedValue(0);
      countAllClients.mockResolvedValue(0);
      countAllRoles.mockResolvedValue(0);
      countAllSessions.mockResolvedValue(0);
      countAllTenants.mockResolvedValue(0);

      const result = await adminService.getPlatformStats();

      expect(result).toEqual({
        totalUsers: 0,
        totalClients: 0,
        totalRoles: 0,
        totalSessions: 0,
        totalTenants: 0,
      });
    });
  });

  // ─── listPlatformUsers ─────────────────────────────────────────────────

  describe('listPlatformUsers', () => {
    it('should return correctly shaped response with pagination', async () => {
      const mockUser = {
        id: 'user-1',
        email: 'user@example.com',
        emailVerified: false,
        displayName: 'Test User',
        avatarUrl: null,
        status: 'active' as const,
        tenantId: 'tenant-1',
        metadata: {},
        createdAt: new Date('2024-01-01T00:00:00Z'),
        updatedAt: new Date('2024-01-01T00:00:00Z'),
      };

      listAllUsers.mockResolvedValue({
        rows: [{ user: mockUser, tenantName: 'Tenant 1', tenantSlug: 'tenant-1' }],
        total: 1,
      });

      const result = await adminService.listPlatformUsers(1, 20);

      expect(listAllUsers).toHaveBeenCalledWith(expect.anything(), 1, 20);
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toHaveProperty('tenantName', 'Tenant 1');
      expect(result.data[0]).toHaveProperty('tenantSlug', 'tenant-1');
      expect(result.data[0]).toHaveProperty('id', 'user-1');
      expect(result.data[0]).toHaveProperty('email', 'user@example.com');
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    });

    it('should calculate totalPages correctly', async () => {
      listAllUsers.mockResolvedValue({ rows: [], total: 45 });

      const result = await adminService.listPlatformUsers(1, 20);

      expect(result.pagination.totalPages).toBe(3);
    });

    it('should include tenant info as null when tenant is deleted', async () => {
      const mockUser = {
        id: 'user-1',
        email: 'user@example.com',
        emailVerified: false,
        displayName: 'Orphan User',
        avatarUrl: null,
        status: 'active' as const,
        tenantId: 'deleted-tenant',
        metadata: {},
        createdAt: new Date('2024-01-01T00:00:00Z'),
        updatedAt: new Date('2024-01-01T00:00:00Z'),
      };

      listAllUsers.mockResolvedValue({
        rows: [{ user: mockUser, tenantName: null, tenantSlug: null }],
        total: 1,
      });

      const result = await adminService.listPlatformUsers(1, 20);

      expect(result.data[0]).toHaveProperty('tenantName', null);
      expect(result.data[0]).toHaveProperty('tenantSlug', null);
    });
  });

  // ─── listPlatformClients ───────────────────────────────────────────────

  describe('listPlatformClients', () => {
    it('should return correctly shaped response with pagination', async () => {
      const mockClient = {
        id: 'client-1',
        clientSecret: 'secret-hash',
        name: 'Test App',
        type: 'web' as const,
        redirectUris: ['https://example.com/callback'],
        allowedScopes: ['openid'],
        tenantId: 'tenant-1',
        settings: {},
        createdAt: new Date('2024-01-01T00:00:00Z'),
        updatedAt: new Date('2024-01-01T00:00:00Z'),
      };

      listAllClients.mockResolvedValue({
        rows: [{ clientApp: mockClient, tenantName: 'Tenant 1', tenantSlug: 'tenant-1' }],
        total: 1,
      });

      const result = await adminService.listPlatformClients(1, 20);

      expect(listAllClients).toHaveBeenCalledWith(expect.anything(), 1, 20);
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toHaveProperty('tenantName', 'Tenant 1');
      expect(result.data[0]).toHaveProperty('tenantSlug', 'tenant-1');
      expect(result.data[0]).toHaveProperty('id', 'client-1');
      expect(result.data[0]).toHaveProperty('name', 'Test App');
      // SECURITY: Client secret should not appear in response
      expect(result.data[0]).not.toHaveProperty('clientSecret');
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    });

    it('should calculate totalPages correctly', async () => {
      listAllClients.mockResolvedValue({ rows: [], total: 100 });

      const result = await adminService.listPlatformClients(1, 20);

      expect(result.pagination.totalPages).toBe(5);
    });
  });

  // ─── getPlatformClient ────────────────────────────────────────────────

  describe('getPlatformClient', () => {
    it('should return a client with tenant info when found', async () => {
      const mockClient = {
        id: 'client-1',
        clientSecret: 'secret-hash',
        name: 'Test App',
        type: 'web' as const,
        redirectUris: ['https://example.com/callback'],
        allowedScopes: ['openid'],
        tenantId: 'tenant-1',
        settings: {},
        createdAt: new Date('2024-01-01T00:00:00Z'),
        updatedAt: new Date('2024-01-01T00:00:00Z'),
      };

      findClientWithTenant.mockResolvedValue({
        clientApp: mockClient,
        tenantName: 'Tenant 1',
        tenantSlug: 'tenant-1',
      });

      const result = await adminService.getPlatformClient('client-1');

      expect(findClientWithTenant).toHaveBeenCalledWith(expect.anything(), 'client-1');
      expect(result).toHaveProperty('id', 'client-1');
      expect(result).toHaveProperty('name', 'Test App');
      expect(result).toHaveProperty('tenantName', 'Tenant 1');
      expect(result).toHaveProperty('tenantSlug', 'tenant-1');
      // SECURITY: Client secret should not appear in response
      expect(result).not.toHaveProperty('clientSecret');
    });

    it('should throw NotFoundError when client does not exist', async () => {
      findClientWithTenant.mockResolvedValue(undefined);

      await expect(adminService.getPlatformClient('nonexistent')).rejects.toThrow(
        'Client application not found.',
      );
    });
  });
});

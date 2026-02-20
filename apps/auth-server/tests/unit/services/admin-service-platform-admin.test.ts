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
  findClientAppById: vi.fn(),
  findClientAppsByTenant: vi.fn(),
  insertClientApp: vi.fn(),
  deleteClientApp: vi.fn(),
  findRoleById: vi.fn(),
  findRolesByTenant: vi.fn(),
  insertRole: vi.fn(),
  deleteRole: vi.fn(),
  assignRoleToUser: vi.fn(),
  removeRoleFromUser: vi.fn(),
  findRolesByUser: vi.fn(),
  insertPermission: vi.fn(),
  insertCredential: vi.fn(),
  insertAuditLog: vi.fn(),
  listTenants: vi.fn(),
  deleteAllSessionsByUser: vi.fn(),
  revokeAllTokensByUser: vi.fn(),
}));

const authDb = await import('@bastion/auth-db');
const findUserById = vi.mocked(authDb.findUserById);
const insertAuditLog = vi.mocked(authDb.insertAuditLog);
const deleteAllSessionsByUser = vi.mocked(authDb.deleteAllSessionsByUser);
const revokeAllTokensByUser = vi.mocked(authDb.revokeAllTokensByUser);

const TENANT_ID = 'tenant-123';
const ACTOR_ID = 'admin-456';
const TARGET_USER_ID = 'user-789';

function mockUser(overrides: Record<string, unknown> = {}) {
  return {
    id: TARGET_USER_ID,
    email: 'user@example.com',
    emailVerified: false,
    displayName: 'Test User',
    avatarUrl: null,
    status: 'active' as const,
    tenantId: TENANT_ID,
    metadata: {},
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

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

describe('AdminService — Platform Admin', () => {
  let deps: ReturnType<typeof createMockDeps>;
  let adminService: AdminService;

  beforeEach(() => {
    vi.clearAllMocks();
    deps = createMockDeps();
    adminService = createAdminService(deps);
    insertAuditLog.mockResolvedValue({} as never);
    deleteAllSessionsByUser.mockResolvedValue(0);
    revokeAllTokensByUser.mockResolvedValue(0);
  });

  // ─── checkIsPlatformAdmin ────────────────────────────────────────────

  describe('checkIsPlatformAdmin', () => {
    it('should return true when OpenFGA tuple exists', async () => {
      deps.authzClient.check.mockResolvedValue(true);

      const result = await adminService.checkIsPlatformAdmin(TARGET_USER_ID);

      expect(result).toBe(true);
      expect(deps.authzClient.check).toHaveBeenCalledWith({
        user: `user:${TARGET_USER_ID}`,
        relation: 'admin',
        object: 'system:platform',
      });
    });

    it('should return false when OpenFGA tuple does not exist', async () => {
      deps.authzClient.check.mockResolvedValue(false);

      const result = await adminService.checkIsPlatformAdmin(TARGET_USER_ID);

      expect(result).toBe(false);
    });

    it('should return false when authzClient throws an error', async () => {
      deps.authzClient.check.mockRejectedValue(new Error('OpenFGA unavailable'));

      const result = await adminService.checkIsPlatformAdmin(TARGET_USER_ID);

      expect(result).toBe(false);
    });
  });

  // ─── promoteToPlatformAdmin ──────────────────────────────────────────

  describe('promoteToPlatformAdmin', () => {
    it('should write the correct OpenFGA tuple when promoting a user', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(false);

      const result = await adminService.promoteToPlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(result).toHaveProperty('isPlatformAdmin', true);
      expect(result).toHaveProperty('id', TARGET_USER_ID);
      expect(deps.authzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${TARGET_USER_ID}`,
        relation: 'admin',
        object: 'system:platform',
      });
    });

    it('should write an audit log entry when promoting a user', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(false);

      await adminService.promoteToPlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(insertAuditLog).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          action: 'admin.user.promoted_platform_admin',
          metadata: { targetUserId: TARGET_USER_ID, actorId: ACTOR_ID },
        }),
      );
    });

    it('should throw NotFoundError when target user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(
        adminService.promoteToPlatformAdmin(TARGET_USER_ID, ACTOR_ID),
      ).rejects.toThrow('User not found.');
    });

    it('should throw ConflictError when user is already a platform admin', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);

      await expect(
        adminService.promoteToPlatformAdmin(TARGET_USER_ID, ACTOR_ID),
      ).rejects.toThrow('User is already a platform admin.');
    });
  });

  // ─── demotePlatformAdmin ─────────────────────────────────────────────

  describe('demotePlatformAdmin', () => {
    it('should delete the correct OpenFGA tuple when demoting a user', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);

      const result = await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(result).toHaveProperty('isPlatformAdmin', false);
      expect(result).toHaveProperty('id', TARGET_USER_ID);
      expect(deps.authzClient.deleteTuple).toHaveBeenCalledWith({
        user: `user:${TARGET_USER_ID}`,
        relation: 'admin',
        object: 'system:platform',
      });
    });

    it('should write an audit log entry with revocation counts when demoting a user', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);
      deleteAllSessionsByUser.mockResolvedValue(2);
      revokeAllTokensByUser.mockResolvedValue(3);

      await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(insertAuditLog).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          action: 'admin.user.demoted_platform_admin',
          metadata: {
            targetUserId: TARGET_USER_ID,
            actorId: ACTOR_ID,
            sessionsRevoked: 2,
            tokensRevoked: 3,
          },
        }),
      );
    });

    it('should throw AuthorizationError when actor tries to demote themselves', async () => {
      await expect(
        adminService.demotePlatformAdmin(ACTOR_ID, ACTOR_ID),
      ).rejects.toThrow('Cannot demote yourself.');
    });

    it('should throw NotFoundError when target user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(
        adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID),
      ).rejects.toThrow('User not found.');
    });

    it('should throw ConflictError when user is not a platform admin', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(false);

      await expect(
        adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID),
      ).rejects.toThrow('User is not a platform admin.');
    });
  });

  // ─── getUser (isPlatformAdmin enrichment) ────────────────────────────

  describe('getUser (isPlatformAdmin enrichment)', () => {
    it('should include isPlatformAdmin: true when user is a platform admin', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);

      const result = await adminService.getUser(TARGET_USER_ID, TENANT_ID);

      expect(result).toHaveProperty('isPlatformAdmin', true);
    });

    it('should include isPlatformAdmin: false when user is not a platform admin', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(false);

      const result = await adminService.getUser(TARGET_USER_ID, TENANT_ID);

      expect(result).toHaveProperty('isPlatformAdmin', false);
    });
  });
});

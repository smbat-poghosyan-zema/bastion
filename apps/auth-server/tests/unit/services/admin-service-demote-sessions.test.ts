import { describe, it, expect, beforeEach, vi } from 'vitest';

import { createAdminService } from '../../../src/services/admin-service.js';

import type { AdminLogger, AdminService } from '../../../src/services/admin-service.js';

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
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
    } satisfies AdminLogger,
  };
}

describe('AdminService — Demote Session Revocation', () => {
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

  // ─── Session/Token Revocation on Demotion ─────────────────────────────

  describe('demotePlatformAdmin — session and token revocation', () => {
    it('should call deleteAllSessionsByUser with correct userId', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);

      await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(deleteAllSessionsByUser).toHaveBeenCalledWith(deps.db, TARGET_USER_ID);
    });

    it('should call revokeAllTokensByUser with correct userId and admin reason', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);

      await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(revokeAllTokensByUser).toHaveBeenCalledWith(deps.db, TARGET_USER_ID, 'admin');
    });

    it('should succeed even when session revocation fails', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);
      deleteAllSessionsByUser.mockRejectedValue(new Error('DB connection lost'));

      const result = await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(result).toHaveProperty('isPlatformAdmin', false);
      expect(result).toHaveProperty('id', TARGET_USER_ID);
    });

    it('should succeed even when token revocation fails', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);
      deleteAllSessionsByUser.mockResolvedValue(3);
      revokeAllTokensByUser.mockRejectedValue(new Error('DB connection lost'));

      const result = await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(result).toHaveProperty('isPlatformAdmin', false);
      expect(result).toHaveProperty('id', TARGET_USER_ID);
    });

    it('should include sessionsRevoked and tokensRevoked in audit log metadata', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);
      deleteAllSessionsByUser.mockResolvedValue(5);
      revokeAllTokensByUser.mockResolvedValue(3);

      await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(insertAuditLog).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          action: 'admin.user.demoted_platform_admin',
          metadata: {
            targetUserId: TARGET_USER_ID,
            actorId: ACTOR_ID,
            sessionsRevoked: 5,
            tokensRevoked: 3,
          },
        }),
      );
    });

    it('should revoke sessions and tokens AFTER FGA tuple deletion', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);

      const callOrder: string[] = [];
      deps.authzClient.deleteTuple.mockImplementation(async () => {
        callOrder.push('deleteTuple');
      });
      deleteAllSessionsByUser.mockImplementation(async () => {
        callOrder.push('deleteAllSessionsByUser');
        return 0;
      });
      revokeAllTokensByUser.mockImplementation(async () => {
        callOrder.push('revokeAllTokensByUser');
        return 0;
      });

      await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(callOrder).toEqual([
        'deleteTuple',
        'deleteAllSessionsByUser',
        'revokeAllTokensByUser',
      ]);
    });

    it('should log revocation failure as a warning without rolling back demotion', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);
      const dbError = new Error('DB connection lost');
      deleteAllSessionsByUser.mockRejectedValue(dbError);

      await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      // SECURITY: FGA tuple was deleted (demotion happened)
      expect(deps.authzClient.deleteTuple).toHaveBeenCalled();

      // Logger.warn was called with error details
      expect(deps.logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ targetUserId: TARGET_USER_ID, actorId: ACTOR_ID }),
        'Failed to revoke sessions/tokens after platform admin demotion',
      );
    });

    it('should log successful revocation counts', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);
      deleteAllSessionsByUser.mockResolvedValue(2);
      revokeAllTokensByUser.mockResolvedValue(4);

      await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(deps.logger.info).toHaveBeenCalledWith(
        {
          targetUserId: TARGET_USER_ID,
          actorId: ACTOR_ID,
          sessionsRevoked: 2,
          tokensRevoked: 4,
        },
        'Revoked all sessions and refresh tokens after platform admin demotion',
      );
    });

    it('should include zero revocation counts in audit log when revocation fails', async () => {
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.check.mockResolvedValue(true);
      deleteAllSessionsByUser.mockRejectedValue(new Error('DB error'));

      await adminService.demotePlatformAdmin(TARGET_USER_ID, ACTOR_ID);

      expect(insertAuditLog).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          metadata: expect.objectContaining({
            sessionsRevoked: 0,
            tokensRevoked: 0,
          }),
        }),
      );
    });
  });
});

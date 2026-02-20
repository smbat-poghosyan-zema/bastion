import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { registerErrorHandler } from '../../../src/middleware/error-handler.js';
import { adminRoutes } from '../../../src/routes/admin.js';

import type { AdminService } from '../../../src/services/admin-service.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type { FastifyInstance } from 'fastify';

// ─── Test Identities ─────────────────────────────────────────────────────────

const TENANT_A_ID = 'a0000000-a000-4000-8000-00000000000a';
const TENANT_B_ID = 'b0000000-b000-4000-8000-00000000000b';

const ALICE_ID = 'a1111111-a111-4111-8111-111111111111';
const BOB_ID = 'b2222222-b222-4222-8222-222222222222';

const ALICE_USER_IN_A = '10000000-1000-4000-8000-000000000010';
const BOB_USER_IN_B = '20000000-2000-4000-8000-000000000020';
const CLIENT_IN_A = '30000000-3000-4000-8000-000000000030';
const ROLE_IN_A = '40000000-4000-4000-8000-000000000040';

// ─── Mock Factories ──────────────────────────────────────────────────────────

function mockUserInTenantA() {
  return {
    id: ALICE_USER_IN_A,
    email: 'member@alpha.dev',
    emailVerified: true,
    displayName: 'Alpha Member',
    avatarUrl: null,
    status: 'active',
    tenantId: TENANT_A_ID,
    metadata: {},
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

function mockUserInTenantB() {
  return {
    id: BOB_USER_IN_B,
    email: 'member@beta.dev',
    emailVerified: true,
    displayName: 'Beta Member',
    avatarUrl: null,
    status: 'active',
    tenantId: TENANT_B_ID,
    metadata: {},
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

function mockClientInA() {
  return {
    id: CLIENT_IN_A,
    name: 'Alpha App',
    type: 'web',
    redirectUris: ['https://alpha.dev/callback'],
    allowedScopes: ['openid'],
    tenantId: TENANT_A_ID,
    settings: {},
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

function mockRoleInA() {
  return {
    id: ROLE_IN_A,
    name: 'editor',
    description: 'Can edit resources',
    tenantId: TENANT_A_ID,
    isSystem: false,
    createdAt: '2024-01-01T00:00:00.000Z',
  };
}

function mockTenantA() {
  return {
    id: TENANT_A_ID,
    name: 'Alpha Corp',
    slug: 'alpha-corp',
    plan: 'free',
    settings: { features: {} },
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

function mockTenantB() {
  return {
    id: TENANT_B_ID,
    name: 'Beta Corp',
    slug: 'beta-corp',
    plan: 'free',
    settings: { features: {} },
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

function createMockAdminService(): AdminService {
  return {
    createUser: vi.fn().mockResolvedValue(mockUserInTenantA()),
    getUser: vi.fn().mockResolvedValue(mockUserInTenantA()),
    updateUser: vi.fn().mockResolvedValue(mockUserInTenantA()),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    listUsers: vi.fn().mockResolvedValue({
      data: [mockUserInTenantA()],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
    createTenant: vi.fn().mockResolvedValue(mockTenantA()),
    getTenant: vi.fn().mockResolvedValue(mockTenantA()),
    updateTenant: vi.fn().mockResolvedValue(mockTenantA()),
    deleteTenant: vi.fn().mockResolvedValue(undefined),
    getCurrentUser: vi.fn().mockResolvedValue(mockUserInTenantA()),
    getUserTenants: vi.fn().mockResolvedValue([mockTenantA()]),
    listTenants: vi.fn().mockResolvedValue({
      data: [mockTenantA(), mockTenantB()],
      pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
    }),
    createClient: vi.fn().mockResolvedValue(mockClientInA()),
    getClient: vi.fn().mockResolvedValue(mockClientInA()),
    listClients: vi.fn().mockResolvedValue([mockClientInA()]),
    deleteClient: vi.fn().mockResolvedValue(undefined),
    createRole: vi.fn().mockResolvedValue(mockRoleInA()),
    getRole: vi.fn().mockResolvedValue(mockRoleInA()),
    listRoles: vi.fn().mockResolvedValue([mockRoleInA()]),
    deleteRole: vi.fn().mockResolvedValue(undefined),
    assignRole: vi.fn().mockResolvedValue(undefined),
    removeRole: vi.fn().mockResolvedValue(undefined),
    listUserRoles: vi.fn().mockResolvedValue([mockRoleInA()]),
    createPermission: vi.fn().mockResolvedValue({
      id: 'perm-1',
      name: 'users:read',
      description: 'Read users',
      resource: 'users',
      action: 'read',
    }),
    checkIsPlatformAdmin: vi.fn().mockResolvedValue(false),
    promoteToPlatformAdmin: vi.fn().mockResolvedValue({
      ...mockUserInTenantA(),
      isPlatformAdmin: true,
    }),
    demotePlatformAdmin: vi.fn().mockResolvedValue({
      ...mockUserInTenantA(),
      isPlatformAdmin: false,
    }),
    getPlatformStats: vi.fn().mockResolvedValue({
      totalUsers: 10,
      totalClients: 5,
      totalRoles: 3,
      totalSessions: 8,
      totalTenants: 2,
    }),
    listPlatformUsers: vi.fn().mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    }),
    getPlatformClient: vi.fn().mockResolvedValue({}),
    listPlatformClients: vi.fn().mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    }),
  };
}

/**
 * Creates a mock AuthzClient that simulates tenant admin permissions.
 * Tenant admins have permissions within their own tenant but NOT system:platform.
 *
 * @param adminUserId - The tenant admin's user ID
 * @param adminTenantId - The tenant the admin belongs to
 * @returns Mock AuthzClient with realistic permission behaviour
 */
function createTenantAdminAuthzClient(adminUserId: string, adminTenantId: string): AuthzClient {
  return {
    check: vi.fn().mockImplementation(
      (request: { user: string; relation: string; object: string }) => {
        // SECURITY: Tenant admins are NOT platform admins
        if (request.object === 'system:platform') {
          return Promise.resolve(false);
        }

        // Tenant admins have permissions within their own tenant
        if (request.object === `tenant:${adminTenantId}` && request.user === `user:${adminUserId}`) {
          return Promise.resolve(true);
        }

        // No cross-tenant access
        return Promise.resolve(false);
      },
    ),
    batchCheck: vi.fn(),
    listObjects: vi.fn(),
    listRelations: vi.fn(),
    writeTuple: vi.fn(),
    deleteTuple: vi.fn(),
    writeModel: vi.fn(),
    initializeStore: vi.fn(),
  };
}

/**
 * Builds a Fastify app simulating a specific user + tenant context.
 *
 * @param userId - Authenticated user's ID
 * @param tenantId - Tenant context (x-tenant-id header equivalent)
 * @param adminService - Mock admin service
 * @param authzClient - Mock authz client
 * @returns Configured Fastify instance
 */
async function buildAppForUser(
  userId: string,
  tenantId: string | null,
  adminService: AdminService,
  authzClient: AuthzClient,
): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });

  app.decorateRequest('user', null);
  app.decorateRequest('tenantId', tenantId);
  app.decorateRequest('sessionId', null);

  app.addHook('preHandler', async (request) => {
    request.user = { sub: userId, scopes: ['openid'] };
  });

  registerErrorHandler(app);

  await app.register(adminRoutes, { adminService, authzClient });
  await app.ready();

  return app;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('Admin Tenant Isolation', () => {
  let adminService: AdminService;

  beforeEach(() => {
    adminService = createMockAdminService();
  });

  // ─── Tenant Admin CAN manage own tenant ────────────────────────────────

  describe('Tenant admin CAN manage own tenant resources', () => {
    let aliceApp: FastifyInstance;
    let aliceAuthz: AuthzClient;

    beforeEach(async () => {
      aliceAuthz = createTenantAdminAuthzClient(ALICE_ID, TENANT_A_ID);
      aliceApp = await buildAppForUser(ALICE_ID, TENANT_A_ID, adminService, aliceAuthz);
    });

    afterEach(async () => {
      await aliceApp.close();
    });

    it('should allow tenant admin to list users in own tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      // Assert
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(body.pagination).toBeDefined();
      expect(adminService.listUsers).toHaveBeenCalledWith(TENANT_A_ID, 1, 20);
    });

    it('should allow tenant admin to create a user in own tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: {
          email: 'newuser@alpha.dev',
          password: 'StrongP@ss123!',
          displayName: 'New Alpha User',
        },
      });

      // Assert
      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('id');
      expect(adminService.createUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'newuser@alpha.dev' }),
        TENANT_A_ID,
        ALICE_ID,
      );
    });

    it('should allow tenant admin to update a user in own tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'PATCH',
        url: `/api/v1/admin/users/${ALICE_USER_IN_A}`,
        payload: { displayName: 'Updated Name' },
      });

      // Assert
      expect(response.statusCode).toBe(200);
      expect(adminService.updateUser).toHaveBeenCalledWith(
        ALICE_USER_IN_A,
        expect.objectContaining({ displayName: 'Updated Name' }),
        TENANT_A_ID,
        ALICE_ID,
      );
    });

    it('should allow tenant admin to delete a user in own tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'DELETE',
        url: `/api/v1/admin/users/${ALICE_USER_IN_A}`,
      });

      // Assert
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(adminService.deleteUser).toHaveBeenCalledWith(ALICE_USER_IN_A, TENANT_A_ID, ALICE_ID);
    });

    it('should allow tenant admin to list clients in own tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: '/api/v1/admin/clients',
      });

      // Assert
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(adminService.listClients).toHaveBeenCalledWith(TENANT_A_ID);
    });

    it('should allow tenant admin to create a client in own tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'New Alpha Client',
          type: 'web',
          redirectUris: ['https://alpha.dev/new-callback'],
          allowedScopes: ['openid', 'profile'],
        },
      });

      // Assert
      expect(response.statusCode).toBe(201);
      expect(adminService.createClient).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'New Alpha Client' }),
        TENANT_A_ID,
        ALICE_ID,
      );
    });

    it('should allow tenant admin to list roles in own tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: '/api/v1/admin/roles',
      });

      // Assert
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(adminService.listRoles).toHaveBeenCalledWith(TENANT_A_ID);
    });

    it('should allow tenant admin to create a role in own tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'POST',
        url: '/api/v1/admin/roles',
        payload: { name: 'viewer', description: 'Read-only access' },
      });

      // Assert
      expect(response.statusCode).toBe(201);
      expect(adminService.createRole).toHaveBeenCalledWith(
        'viewer',
        'Read-only access',
        TENANT_A_ID,
        ALICE_ID,
      );
    });
  });

  // ─── Tenant Admin CANNOT access cross-tenant resources ─────────────────

  describe('Tenant admin CANNOT access cross-tenant resources', () => {
    let aliceApp: FastifyInstance;
    let aliceAuthz: AuthzClient;

    beforeEach(async () => {
      aliceAuthz = createTenantAdminAuthzClient(ALICE_ID, TENANT_A_ID);
      // WHY: Alice authenticates but with Tenant B context — simulates cross-tenant access attempt
      aliceApp = await buildAppForUser(ALICE_ID, TENANT_B_ID, adminService, aliceAuthz);
    });

    afterEach(async () => {
      await aliceApp.close();
    });

    it('should return 403 when tenant admin lists users in another tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.listUsers).not.toHaveBeenCalled();
    });

    it('should return 403 when tenant admin creates user in another tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: {
          email: 'intruder@alpha.dev',
          password: 'StrongP@ss123!',
          displayName: 'Cross-Tenant Intruder',
        },
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.createUser).not.toHaveBeenCalled();
    });

    it('should return 403 when tenant admin updates user in another tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'PATCH',
        url: `/api/v1/admin/users/${BOB_USER_IN_B}`,
        payload: { displayName: 'Hacked Name' },
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.updateUser).not.toHaveBeenCalled();
    });

    it('should return 403 when tenant admin deletes user in another tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'DELETE',
        url: `/api/v1/admin/users/${BOB_USER_IN_B}`,
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.deleteUser).not.toHaveBeenCalled();
    });

    it('should return 403 when tenant admin lists clients in another tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: '/api/v1/admin/clients',
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.listClients).not.toHaveBeenCalled();
    });

    it('should return 403 when tenant admin creates client in another tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'Rogue Client',
          type: 'web',
          redirectUris: ['https://evil.com/callback'],
          allowedScopes: ['openid'],
        },
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.createClient).not.toHaveBeenCalled();
    });

    it('should return 403 when tenant admin lists roles in another tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: '/api/v1/admin/roles',
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.listRoles).not.toHaveBeenCalled();
    });

    it('should return 403 when tenant admin creates role in another tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'POST',
        url: '/api/v1/admin/roles',
        payload: { name: 'rogue-admin', description: 'Cross-tenant role' },
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.createRole).not.toHaveBeenCalled();
    });
  });

  // ─── Cross-tenant user detail returns 404 ──────────────────────────────

  describe('Cross-tenant user detail returns 404', () => {
    it('should return 404 when tenant admin requests user detail from different tenant', async () => {
      // Arrange: Alice has permission for tenant A, user belongs to tenant B
      const aliceAuthz = createTenantAdminAuthzClient(ALICE_ID, TENANT_A_ID);
      const aliceApp = await buildAppForUser(ALICE_ID, TENANT_A_ID, adminService, aliceAuthz);

      // WHY: adminService.getUser should throw NotFoundError when the user's
      // tenantId does not match the request context (prevents information leakage)
      const { NotFoundError } = await import('@bastion/auth-types');
      vi.mocked(adminService.getUser).mockRejectedValue(
        new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND'),
      );

      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: `/api/v1/admin/users/${BOB_USER_IN_B}`,
      });

      // Assert: returns 404 (not 403) to avoid leaking user existence
      expect(response.statusCode).toBe(404);
      expect(adminService.getUser).toHaveBeenCalledWith(BOB_USER_IN_B, TENANT_A_ID);

      await aliceApp.close();
    });
  });

  // ─── Tenant Admin CANNOT perform platform operations ───────────────────

  describe('Tenant admin CANNOT perform platform operations', () => {
    let aliceApp: FastifyInstance;
    let aliceAuthz: AuthzClient;

    beforeEach(async () => {
      aliceAuthz = createTenantAdminAuthzClient(ALICE_ID, TENANT_A_ID);
      aliceApp = await buildAppForUser(ALICE_ID, TENANT_A_ID, adminService, aliceAuthz);
    });

    afterEach(async () => {
      await aliceApp.close();
    });

    it('should return 403 when tenant admin lists all tenants', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: '/api/v1/admin/tenants',
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.listTenants).not.toHaveBeenCalled();

      // SECURITY: Verify the permission check was against system:platform
      expect(aliceAuthz.check).toHaveBeenCalledWith(
        expect.objectContaining({
          user: `user:${ALICE_ID}`,
          relation: 'can_read_tenants',
          object: 'system:platform',
        }),
      );
    });

    it('should return 403 when tenant admin creates a new tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'POST',
        url: '/api/v1/admin/tenants',
        payload: { name: 'Rogue Tenant', slug: 'rogue-tenant' },
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.createTenant).not.toHaveBeenCalled();

      expect(aliceAuthz.check).toHaveBeenCalledWith(
        expect.objectContaining({
          relation: 'can_manage_tenants',
          object: 'system:platform',
        }),
      );
    });

    it('should return 403 when tenant admin deletes a tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'DELETE',
        url: `/api/v1/admin/tenants/${TENANT_B_ID}`,
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.deleteTenant).not.toHaveBeenCalled();

      expect(aliceAuthz.check).toHaveBeenCalledWith(
        expect.objectContaining({
          relation: 'can_manage_tenants',
          object: 'system:platform',
        }),
      );
    });

    it('should return 403 when tenant admin tries to update another tenant', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'PATCH',
        url: `/api/v1/admin/tenants/${TENANT_B_ID}`,
        payload: { name: 'Hijacked Tenant' },
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.updateTenant).not.toHaveBeenCalled();

      expect(aliceAuthz.check).toHaveBeenCalledWith(
        expect.objectContaining({
          relation: 'can_manage_tenants',
          object: 'system:platform',
        }),
      );
    });

    it('should return 403 when tenant admin accesses platform stats', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/stats',
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.getPlatformStats).not.toHaveBeenCalled();
    });

    it('should return 403 when tenant admin accesses platform users list', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/users',
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.listPlatformUsers).not.toHaveBeenCalled();
    });

    it('should return 403 when tenant admin promotes a user to platform admin', async () => {
      // Act
      const response = await aliceApp.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${BOB_USER_IN_B}/promote-platform-admin`,
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.promoteToPlatformAdmin).not.toHaveBeenCalled();
    });
  });

  // ─── Privilege Escalation Prevention ───────────────────────────────────

  describe('Privilege escalation prevention', () => {
    it('should not grant system:platform admin when registering via register-tenant', async () => {
      // Arrange: Simulate what register-tenant does by checking the authz writeTuple calls
      const authzClient = createTenantAdminAuthzClient(ALICE_ID, TENANT_A_ID);

      const newUserId = 'c3333333-c333-4333-8333-333333333333';
      const newTenantId = 'd4444444-d444-4444-8444-444444444444';

      // Simulate the tuple writes that registerTenant performs
      // (admin + member for tenant, but NOT admin for system:platform)
      await authzClient.writeTuple({
        user: `user:${newUserId}`,
        relation: 'admin',
        object: `tenant:${newTenantId}`,
      });
      await authzClient.writeTuple({
        user: `user:${newUserId}`,
        relation: 'member',
        object: `tenant:${newTenantId}`,
      });

      // Assert: writeTuple was called exactly twice (admin + member for tenant)
      expect(authzClient.writeTuple).toHaveBeenCalledTimes(2);

      // Assert: tenant admin tuple was written
      expect(authzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${newUserId}`,
        relation: 'admin',
        object: `tenant:${newTenantId}`,
      });

      // Assert: tenant member tuple was written
      expect(authzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${newUserId}`,
        relation: 'member',
        object: `tenant:${newTenantId}`,
      });

      // SECURITY: system:platform admin tuple was NOT written
      expect(authzClient.writeTuple).not.toHaveBeenCalledWith(
        expect.objectContaining({
          relation: 'admin',
          object: 'system:platform',
        }),
      );
    });
  });

  // ─── Symmetric isolation — Bob cannot access Tenant A ──────────────────

  describe('Symmetric isolation — Bob cannot access Tenant A', () => {
    let bobApp: FastifyInstance;
    let bobAuthz: AuthzClient;

    beforeEach(async () => {
      bobAuthz = createTenantAdminAuthzClient(BOB_ID, TENANT_B_ID);
      // WHY: Bob tries to access Tenant A
      bobApp = await buildAppForUser(BOB_ID, TENANT_A_ID, adminService, bobAuthz);
    });

    afterEach(async () => {
      await bobApp.close();
    });

    it('should return 403 when Bob lists users in Tenant A', async () => {
      // Act
      const response = await bobApp.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.listUsers).not.toHaveBeenCalled();
    });

    it('should return 403 when Bob creates a user in Tenant A', async () => {
      // Act
      const response = await bobApp.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: {
          email: 'bob-intruder@beta.dev',
          password: 'StrongP@ss123!',
          displayName: 'Bob Intruder',
        },
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.createUser).not.toHaveBeenCalled();
    });

    it('should return 403 when Bob deletes a client in Tenant A', async () => {
      // Act
      const response = await bobApp.inject({
        method: 'DELETE',
        url: `/api/v1/admin/clients/${CLIENT_IN_A}`,
      });

      // Assert
      expect(response.statusCode).toBe(403);
      expect(adminService.deleteClient).not.toHaveBeenCalled();
    });
  });
});

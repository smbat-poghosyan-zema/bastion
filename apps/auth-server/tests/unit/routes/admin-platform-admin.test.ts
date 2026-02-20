import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { adminRoutes } from '../../../src/routes/admin.js';
import { registerErrorHandler } from '../../../src/middleware/error-handler.js';

import type { AdminService } from '../../../src/services/admin-service.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type { FastifyInstance } from 'fastify';

const USER_ID = '10000000-1000-4000-8000-000000000001';
const TENANT_ID = '10000000-1000-4000-8000-000000000002';
const TARGET_USER_ID = '10000000-1000-4000-8000-000000000003';

function mockUser() {
  return {
    id: TARGET_USER_ID,
    email: 'user@example.com',
    emailVerified: false,
    displayName: 'Test User',
    avatarUrl: null,
    status: 'active',
    tenantId: TENANT_ID,
    metadata: {},
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

function mockTenant() {
  return {
    id: TENANT_ID,
    name: 'Test Tenant',
    slug: 'test-tenant',
    plan: 'free',
    settings: { features: {} },
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

function createMockAdminService(): AdminService {
  return {
    createUser: vi.fn().mockResolvedValue(mockUser()),
    getUser: vi.fn().mockResolvedValue({ ...mockUser(), isPlatformAdmin: false }),
    updateUser: vi.fn().mockResolvedValue(mockUser()),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    listUsers: vi.fn().mockResolvedValue({
      data: [mockUser()],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
    createTenant: vi.fn().mockResolvedValue(mockTenant()),
    getTenant: vi.fn().mockResolvedValue(mockTenant()),
    updateTenant: vi.fn().mockResolvedValue(mockTenant()),
    deleteTenant: vi.fn().mockResolvedValue(undefined),
    getCurrentUser: vi.fn().mockResolvedValue(mockUser()),
    getUserTenants: vi.fn().mockResolvedValue([mockTenant()]),
    listTenants: vi.fn().mockResolvedValue({
      data: [mockTenant()],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
    createClient: vi.fn().mockResolvedValue({}),
    getClient: vi.fn().mockResolvedValue({}),
    listClients: vi.fn().mockResolvedValue([]),
    deleteClient: vi.fn().mockResolvedValue(undefined),
    createRole: vi.fn().mockResolvedValue({}),
    getRole: vi.fn().mockResolvedValue({}),
    listRoles: vi.fn().mockResolvedValue([]),
    deleteRole: vi.fn().mockResolvedValue(undefined),
    assignRole: vi.fn().mockResolvedValue(undefined),
    removeRole: vi.fn().mockResolvedValue(undefined),
    listUserRoles: vi.fn().mockResolvedValue([]),
    createPermission: vi.fn().mockResolvedValue({}),
    checkIsPlatformAdmin: vi.fn().mockResolvedValue(false),
    promoteToPlatformAdmin: vi.fn().mockResolvedValue({ ...mockUser(), isPlatformAdmin: true }),
    demotePlatformAdmin: vi.fn().mockResolvedValue({ ...mockUser(), isPlatformAdmin: false }),
  };
}

function createMockAuthzClient(): AuthzClient {
  return {
    check: vi.fn().mockResolvedValue(true),
    batchCheck: vi.fn(),
    listObjects: vi.fn(),
    listRelations: vi.fn(),
    writeTuple: vi.fn(),
    deleteTuple: vi.fn(),
    writeModel: vi.fn(),
    initializeStore: vi.fn(),
  };
}

describe('admin platform admin routes', () => {
  let app: FastifyInstance;
  let adminService: AdminService;
  let authzClient: AuthzClient;

  beforeEach(async () => {
    app = Fastify({ logger: false });
    adminService = createMockAdminService();
    authzClient = createMockAuthzClient();

    app.decorateRequest('user', null);
    app.decorateRequest('tenantId', TENANT_ID);
    app.decorateRequest('sessionId', null);

    app.addHook('preHandler', async (request) => {
      request.user = { sub: USER_ID, scopes: ['openid'] };
    });

    registerErrorHandler(app);

    await app.register(adminRoutes, { adminService, authzClient });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  // ─── POST /api/v1/admin/users/:id/promote-platform-admin ─────────────

  describe('POST /api/v1/admin/users/:id/promote-platform-admin', () => {
    it('should return 200 and promoted user when successful', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${TARGET_USER_ID}/promote-platform-admin`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('isPlatformAdmin', true);
      expect(body.data).toHaveProperty('id', TARGET_USER_ID);
      expect(adminService.promoteToPlatformAdmin).toHaveBeenCalledWith(TARGET_USER_ID, USER_ID);
    });

    it('should check can_manage_tenants permission on system:platform', async () => {
      await app.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${TARGET_USER_ID}/promote-platform-admin`,
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_manage_tenants',
        object: 'system:platform',
      });
    });

    it('should return 403 when actor lacks can_manage_tenants permission', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${TARGET_USER_ID}/promote-platform-admin`,
      });

      expect(response.statusCode).toBe(403);
      expect(adminService.promoteToPlatformAdmin).not.toHaveBeenCalled();
    });

    it('should return 409 when user is already a platform admin', async () => {
      const { ConflictError } = await import('@bastion/auth-types');
      vi.mocked(adminService.promoteToPlatformAdmin).mockRejectedValue(
        new ConflictError('User is already a platform admin.', 'ALREADY_PLATFORM_ADMIN'),
      );

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${TARGET_USER_ID}/promote-platform-admin`,
      });

      expect(response.statusCode).toBe(409);
    });

    it('should return 404 when target user does not exist', async () => {
      const { NotFoundError } = await import('@bastion/auth-types');
      vi.mocked(adminService.promoteToPlatformAdmin).mockRejectedValue(
        new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND'),
      );

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/users/nonexistent-id/promote-platform-admin',
      });

      expect(response.statusCode).toBe(404);
    });
  });

  // ─── POST /api/v1/admin/users/:id/demote-platform-admin ──────────────

  describe('POST /api/v1/admin/users/:id/demote-platform-admin', () => {
    it('should return 200 and demoted user when successful', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${TARGET_USER_ID}/demote-platform-admin`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('isPlatformAdmin', false);
      expect(body.data).toHaveProperty('id', TARGET_USER_ID);
      expect(adminService.demotePlatformAdmin).toHaveBeenCalledWith(TARGET_USER_ID, USER_ID);
    });

    it('should check can_manage_tenants permission on system:platform', async () => {
      await app.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${TARGET_USER_ID}/demote-platform-admin`,
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_manage_tenants',
        object: 'system:platform',
      });
    });

    it('should return 403 when actor lacks can_manage_tenants permission', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${TARGET_USER_ID}/demote-platform-admin`,
      });

      expect(response.statusCode).toBe(403);
      expect(adminService.demotePlatformAdmin).not.toHaveBeenCalled();
    });

    it('should return 409 when user is not a platform admin', async () => {
      const { ConflictError } = await import('@bastion/auth-types');
      vi.mocked(adminService.demotePlatformAdmin).mockRejectedValue(
        new ConflictError('User is not a platform admin.', 'NOT_PLATFORM_ADMIN'),
      );

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${TARGET_USER_ID}/demote-platform-admin`,
      });

      expect(response.statusCode).toBe(409);
    });

    it('should return 403 when actor tries to demote themselves', async () => {
      const { AuthorizationError } = await import('@bastion/auth-types');
      vi.mocked(adminService.demotePlatformAdmin).mockRejectedValue(
        new AuthorizationError('Cannot demote yourself.', 'SELF_DEMOTION_DENIED'),
      );

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/users/${USER_ID}/demote-platform-admin`,
      });

      expect(response.statusCode).toBe(403);
    });
  });

  // ─── GET /api/v1/admin/users/:id (isPlatformAdmin enrichment) ────────

  describe('GET /api/v1/admin/users/:id (isPlatformAdmin)', () => {
    it('should include isPlatformAdmin field in the response', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/users/${TARGET_USER_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('isPlatformAdmin', false);
    });

    it('should include isPlatformAdmin true when user is platform admin', async () => {
      vi.mocked(adminService.getUser).mockResolvedValue({
        ...mockUser(),
        isPlatformAdmin: true,
      });

      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/users/${TARGET_USER_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('isPlatformAdmin', true);
    });
  });
});

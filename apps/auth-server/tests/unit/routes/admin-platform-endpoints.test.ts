import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { adminRoutes } from '../../../src/routes/admin.js';

import type { AdminService } from '../../../src/services/admin-service.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type { FastifyInstance } from 'fastify';

const USER_ID = '10000000-1000-4000-8000-000000000001';
const TENANT_ID = '10000000-1000-4000-8000-000000000002';
const TARGET_USER_ID = '10000000-1000-4000-8000-000000000003';
const CLIENT_ID = '10000000-1000-4000-8000-000000000005';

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
    tenantName: 'Test Tenant',
    tenantSlug: 'test-tenant',
  };
}

function mockClient() {
  return {
    id: CLIENT_ID,
    name: 'Test App',
    type: 'web',
    redirectUris: ['https://example.com/callback'],
    allowedScopes: ['openid'],
    tenantId: TENANT_ID,
    settings: {},
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    tenantName: 'Test Tenant',
    tenantSlug: 'test-tenant',
  };
}

function createMockAdminService(): AdminService {
  return {
    createUser: vi.fn().mockResolvedValue({}),
    getUser: vi.fn().mockResolvedValue({}),
    updateUser: vi.fn().mockResolvedValue({}),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    listUsers: vi.fn().mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    }),
    createTenant: vi.fn().mockResolvedValue({}),
    getTenant: vi.fn().mockResolvedValue({}),
    updateTenant: vi.fn().mockResolvedValue({}),
    deleteTenant: vi.fn().mockResolvedValue(undefined),
    getCurrentUser: vi.fn().mockResolvedValue({}),
    getUserTenants: vi.fn().mockResolvedValue([]),
    listTenants: vi.fn().mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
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
    promoteToPlatformAdmin: vi.fn().mockResolvedValue({}),
    demotePlatformAdmin: vi.fn().mockResolvedValue({}),
    getPlatformStats: vi.fn().mockResolvedValue({
      totalUsers: 100,
      totalClients: 25,
      totalRoles: 10,
      totalSessions: 50,
      totalTenants: 5,
    }),
    listPlatformUsers: vi.fn().mockResolvedValue({
      data: [mockUser()],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
    listPlatformClients: vi.fn().mockResolvedValue({
      data: [mockClient()],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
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

describe('Platform Admin Endpoints', () => {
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

    await app.register(adminRoutes, { adminService, authzClient });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  // ─── GET /api/v1/admin/platform/stats ──────────────────────────────────

  describe('GET /api/v1/admin/platform/stats', () => {
    it('should return all count fields', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/stats',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('totalUsers', 100);
      expect(body.data).toHaveProperty('totalClients', 25);
      expect(body.data).toHaveProperty('totalRoles', 10);
      expect(body.data).toHaveProperty('totalSessions', 50);
      expect(body.data).toHaveProperty('totalTenants', 5);
      expect(adminService.getPlatformStats).toHaveBeenCalled();
    });

    it('should require platform admin permission (can_manage_tenants on system:platform)', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/stats',
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_manage_tenants',
        object: 'system:platform',
      });
    });

    it('should return 403 for non-platform admins', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/stats',
      });

      expect(response.statusCode).toBe(403);
    });

    it('should not require tenant context', async () => {
      const noTenantApp = Fastify({ logger: false });
      noTenantApp.decorateRequest('user', null);
      noTenantApp.decorateRequest('tenantId', null);
      noTenantApp.decorateRequest('sessionId', null);
      noTenantApp.addHook('preHandler', async (request) => {
        request.user = { sub: USER_ID, scopes: ['openid'] };
      });
      await noTenantApp.register(adminRoutes, {
        adminService,
        authzClient: createMockAuthzClient(),
      });
      await noTenantApp.ready();

      const response = await noTenantApp.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/stats',
      });

      expect(response.statusCode).toBe(200);
      await noTenantApp.close();
    });
  });

  // ─── GET /api/v1/admin/platform/users ──────────────────────────────────

  describe('GET /api/v1/admin/platform/users', () => {
    it('should return paginated users with tenant info', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/users',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(body.data[0]).toHaveProperty('tenantName', 'Test Tenant');
      expect(body.data[0]).toHaveProperty('tenantSlug', 'test-tenant');
      expect(body.pagination).toBeDefined();
      expect(body.pagination.page).toBe(1);
      expect(body.pagination.limit).toBe(20);
    });

    it('should respect page and limit params', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/users?page=3&limit=50',
      });

      expect(adminService.listPlatformUsers).toHaveBeenCalledWith(3, 50);
    });

    it('should use default page=1 and limit=20', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/users',
      });

      expect(adminService.listPlatformUsers).toHaveBeenCalledWith(1, 20);
    });

    it('should require platform admin permission', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/users',
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_manage_tenants',
        object: 'system:platform',
      });
    });

    it('should return 403 for non-platform admins', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/users',
      });

      expect(response.statusCode).toBe(403);
    });
  });

  // ─── GET /api/v1/admin/platform/clients ────────────────────────────────

  describe('GET /api/v1/admin/platform/clients', () => {
    it('should return paginated clients with tenant info', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/clients',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(body.data[0]).toHaveProperty('tenantName', 'Test Tenant');
      expect(body.data[0]).toHaveProperty('tenantSlug', 'test-tenant');
      expect(body.pagination).toBeDefined();
    });

    it('should respect page and limit params', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/clients?page=2&limit=10',
      });

      expect(adminService.listPlatformClients).toHaveBeenCalledWith(2, 10);
    });

    it('should require platform admin permission', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/clients',
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_manage_tenants',
        object: 'system:platform',
      });
    });

    it('should return 403 for non-platform admins', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/platform/clients',
      });

      expect(response.statusCode).toBe(403);
    });
  });
});

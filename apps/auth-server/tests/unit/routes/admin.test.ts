import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { adminRoutes } from '../../../src/routes/admin.js';

import type { AdminService } from '../../../src/services/admin-service.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type { FastifyInstance } from 'fastify';

const USER_ID = '10000000-1000-4000-8000-000000000001';
const TENANT_ID = '10000000-1000-4000-8000-000000000002';
const TARGET_USER_ID = '10000000-1000-4000-8000-000000000003';
const ROLE_ID = '10000000-1000-4000-8000-000000000004';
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
  };
}

function mockRole() {
  return {
    id: ROLE_ID,
    name: 'admin',
    description: 'Administrator',
    tenantId: TENANT_ID,
    isSystem: false,
    createdAt: '2024-01-01T00:00:00.000Z',
  };
}

function createMockAdminService(): AdminService {
  return {
    createUser: vi.fn().mockResolvedValue(mockUser()),
    getUser: vi.fn().mockResolvedValue(mockUser()),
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
    createClient: vi.fn().mockResolvedValue(mockClient()),
    getClient: vi.fn().mockResolvedValue(mockClient()),
    listClients: vi.fn().mockResolvedValue([mockClient()]),
    deleteClient: vi.fn().mockResolvedValue(undefined),
    createRole: vi.fn().mockResolvedValue(mockRole()),
    getRole: vi.fn().mockResolvedValue(mockRole()),
    listRoles: vi.fn().mockResolvedValue([mockRole()]),
    deleteRole: vi.fn().mockResolvedValue(undefined),
    assignRole: vi.fn().mockResolvedValue(undefined),
    removeRole: vi.fn().mockResolvedValue(undefined),
    listUserRoles: vi.fn().mockResolvedValue([mockRole()]),
    createPermission: vi.fn().mockResolvedValue({
      id: 'perm-1',
      name: 'users:read',
      description: 'Read users',
      resource: 'users',
      action: 'read',
    }),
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

describe('adminRoutes', () => {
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

  // ─── Current User ("me") ────────────────────────────────────────────────

  describe('GET /api/v1/admin/users/me', () => {
    it('should return the current authenticated user', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users/me',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('id', TARGET_USER_ID);
      expect(adminService.getCurrentUser).toHaveBeenCalledWith(USER_ID);
    });

    it('should not require a tenant header', async () => {
      const noTenantApp = Fastify({ logger: false });
      noTenantApp.decorateRequest('user', null);
      noTenantApp.decorateRequest('tenantId', null);
      noTenantApp.decorateRequest('sessionId', null);
      noTenantApp.addHook('preHandler', async (request) => {
        request.user = { sub: USER_ID, scopes: ['openid'] };
      });
      await noTenantApp.register(adminRoutes, { adminService, authzClient });
      await noTenantApp.ready();

      const response = await noTenantApp.inject({
        method: 'GET',
        url: '/api/v1/admin/users/me',
      });

      expect(response.statusCode).toBe(200);
      await noTenantApp.close();
    });

    it('should not require permission checks', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users/me',
      });

      expect(authzClient.check).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/v1/admin/users/me/tenants', () => {
    it('should return tenants for the current user', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users/me/tenants',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(body.data[0]).toHaveProperty('id', TENANT_ID);
      expect(adminService.getUserTenants).toHaveBeenCalledWith(USER_ID);
    });

    it('should not require a tenant header', async () => {
      const noTenantApp = Fastify({ logger: false });
      noTenantApp.decorateRequest('user', null);
      noTenantApp.decorateRequest('tenantId', null);
      noTenantApp.decorateRequest('sessionId', null);
      noTenantApp.addHook('preHandler', async (request) => {
        request.user = { sub: USER_ID, scopes: ['openid'] };
      });
      await noTenantApp.register(adminRoutes, { adminService, authzClient });
      await noTenantApp.ready();

      const response = await noTenantApp.inject({
        method: 'GET',
        url: '/api/v1/admin/users/me/tenants',
      });

      expect(response.statusCode).toBe(200);
      await noTenantApp.close();
    });

    it('should not require permission checks', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users/me/tenants',
      });

      expect(authzClient.check).not.toHaveBeenCalled();
    });
  });

  // ─── Users ──────────────────────────────────────────────────────────────

  describe('POST /api/v1/admin/users', () => {
    it('should create a user and return 201', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: {
          email: 'user@example.com',
          password: 'StrongP@ss123!',
          displayName: 'Test User',
        },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('id', TARGET_USER_ID);
      expect(adminService.createUser).toHaveBeenCalled();
    });

    it('should check can_manage_users permission', async () => {
      // WHY: First call is platform admin check (return false), second is the actual perm check
      vi.mocked(authzClient.check)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      await app.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: {
          email: 'user@example.com',
          password: 'StrongP@ss123!',
          displayName: 'Test User',
        },
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_manage_users',
        object: `tenant:${TENANT_ID}`,
      });
    });
  });

  describe('GET /api/v1/admin/users', () => {
    it('should return paginated user list', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(body.pagination).toBeDefined();
    });

    it('should pass pagination params to service', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users?page=2&limit=10',
      });

      expect(adminService.listUsers).toHaveBeenCalledWith(TENANT_ID, 2, 10);
    });

    it('should check can_read_users permission', async () => {
      // WHY: First call is platform admin check (return false), second is the actual perm check
      vi.mocked(authzClient.check)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_read_users',
        object: `tenant:${TENANT_ID}`,
      });
    });
  });

  describe('GET /api/v1/admin/users/:id', () => {
    it('should return a specific user', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/users/${TARGET_USER_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('id', TARGET_USER_ID);
    });
  });

  describe('PATCH /api/v1/admin/users/:id', () => {
    it('should update a user', async () => {
      const response = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/users/${TARGET_USER_ID}`,
        payload: { displayName: 'Updated Name' },
      });

      expect(response.statusCode).toBe(200);
      expect(adminService.updateUser).toHaveBeenCalled();
    });
  });

  describe('DELETE /api/v1/admin/users/:id', () => {
    it('should delete a user and return success', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/v1/admin/users/${TARGET_USER_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
    });
  });

  describe('GET /api/v1/admin/users/:id/roles', () => {
    it('should return user roles', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/users/${TARGET_USER_ID}/roles`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
    });
  });

  // ─── Tenants ────────────────────────────────────────────────────────────

  describe('POST /api/v1/admin/tenants', () => {
    it('should create a tenant and return 201', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/tenants',
        payload: { name: 'New Tenant', slug: 'new-tenant' },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('slug', 'test-tenant');
    });

    it('should check can_manage_tenants permission on system:platform', async () => {
      await app.inject({
        method: 'POST',
        url: '/api/v1/admin/tenants',
        payload: { name: 'New Tenant', slug: 'new-tenant' },
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_manage_tenants',
        object: 'system:platform',
      });
    });
  });

  describe('GET /api/v1/admin/tenants/:id', () => {
    it('should return a specific tenant', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/tenants/${TENANT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('id', TENANT_ID);
    });
  });

  describe('GET /api/v1/admin/tenants', () => {
    it('should return paginated tenant list', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/tenants',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(body.pagination).toBeDefined();
    });

    it('should pass pagination params to service', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/tenants?page=2&limit=10',
      });

      expect(adminService.listTenants).toHaveBeenCalledWith(2, 10);
    });

    it('should check can_read_tenants permission on system:platform', async () => {
      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/tenants',
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_read_tenants',
        object: 'system:platform',
      });
    });
  });

  describe('PATCH /api/v1/admin/tenants/:id', () => {
    it('should update a tenant', async () => {
      const response = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/tenants/${TENANT_ID}`,
        payload: { name: 'Updated Tenant', plan: 'pro' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('id', TENANT_ID);
      expect(adminService.updateTenant).toHaveBeenCalledWith(
        TENANT_ID,
        { name: 'Updated Tenant', plan: 'pro' },
        USER_ID,
      );
    });

    it('should check can_manage_tenants permission on system:platform', async () => {
      await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/tenants/${TENANT_ID}`,
        payload: { name: 'Updated' },
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'can_manage_tenants',
        object: 'system:platform',
      });
    });

    it('should return 403 when permission check fails', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/tenants/${TENANT_ID}`,
        payload: { name: 'Updated' },
      });

      expect(response.statusCode).toBe(403);
    });
  });

  describe('DELETE /api/v1/admin/tenants/:id', () => {
    it('should delete a tenant', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/v1/admin/tenants/${TENANT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
    });
  });

  // ─── Clients ────────────────────────────────────────────────────────────

  describe('POST /api/v1/admin/clients', () => {
    it('should create a client and return 201', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'Test App',
          type: 'web',
          redirectUris: ['https://example.com/callback'],
          allowedScopes: ['openid'],
        },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('id', CLIENT_ID);
    });
  });

  describe('GET /api/v1/admin/clients', () => {
    it('should return client list', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/clients',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
    });
  });

  describe('GET /api/v1/admin/clients/:id', () => {
    it('should return a specific client', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/clients/${CLIENT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('id', CLIENT_ID);
    });
  });

  describe('DELETE /api/v1/admin/clients/:id', () => {
    it('should delete a client', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/v1/admin/clients/${CLIENT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
    });
  });

  // ─── Roles ──────────────────────────────────────────────────────────────

  describe('POST /api/v1/admin/roles', () => {
    it('should create a role and return 201', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/roles',
        payload: { name: 'admin', description: 'Administrator' },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('name', 'admin');
    });

    it('should return error when name is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/roles',
        payload: { description: 'No name' },
      });

      expect(response.statusCode).toBe(401);
    });
  });

  describe('GET /api/v1/admin/roles', () => {
    it('should return role list', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/roles',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
    });
  });

  describe('GET /api/v1/admin/roles/:id', () => {
    it('should return a specific role', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/roles/${ROLE_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('id', ROLE_ID);
    });
  });

  describe('DELETE /api/v1/admin/roles/:id', () => {
    it('should delete a role', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/v1/admin/roles/${ROLE_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
    });
  });

  // ─── Role Assignment ────────────────────────────────────────────────────

  describe('POST /api/v1/admin/roles/assign', () => {
    it('should assign a role to a user', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/roles/assign',
        payload: {
          userId: TARGET_USER_ID,
          roleId: ROLE_ID,
        },
      });

      if (response.statusCode !== 200) {
        console.error('Assign role error:', response.payload);
      }
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(adminService.assignRole).toHaveBeenCalledWith(
        TARGET_USER_ID,
        ROLE_ID,
        TENANT_ID,
        USER_ID,
      );
    });
  });

  describe('POST /api/v1/admin/roles/remove', () => {
    it('should remove a role from a user', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/roles/remove',
        payload: {
          userId: TARGET_USER_ID,
          roleId: ROLE_ID,
        },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(adminService.removeRole).toHaveBeenCalledWith(
        TARGET_USER_ID,
        ROLE_ID,
        TENANT_ID,
        USER_ID,
      );
    });
  });

  // ─── Permissions ────────────────────────────────────────────────────────

  describe('POST /api/v1/admin/permissions', () => {
    it('should create a permission and return 201', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/permissions',
        payload: {
          name: 'users:read',
          description: 'Read users',
          resource: 'users',
          action: 'read',
        },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveProperty('name', 'users:read');
    });

    it('should return error when required fields are missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/permissions',
        payload: { name: 'test' },
      });

      expect(response.statusCode).toBe(401);
    });

    it('should return error when action is invalid', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/permissions',
        payload: {
          name: 'test',
          resource: 'users',
          action: 'invalid',
        },
      });

      expect(response.statusCode).toBe(401);
    });
  });

  // ─── Authorization ─────────────────────────────────────────────────────

  describe('authorization', () => {
    it('should return 403 when permission check fails', async () => {
      vi.mocked(authzClient.check).mockResolvedValue(false);

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(response.statusCode).toBe(403);
    });

    it('should return 401 when user is not authenticated', async () => {
      const unauthApp = Fastify({ logger: false });
      unauthApp.decorateRequest('user', null);
      unauthApp.decorateRequest('tenantId', TENANT_ID);
      unauthApp.decorateRequest('sessionId', null);
      await unauthApp.register(adminRoutes, { adminService, authzClient });
      await unauthApp.ready();

      const response = await unauthApp.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(response.statusCode).toBe(401);
      await unauthApp.close();
    });

    it('should return 401 when tenant context is missing', async () => {
      const noTenantApp = Fastify({ logger: false });
      noTenantApp.decorateRequest('user', null);
      noTenantApp.decorateRequest('tenantId', null);
      noTenantApp.decorateRequest('sessionId', null);
      noTenantApp.addHook('preHandler', async (request) => {
        request.user = { sub: USER_ID, scopes: ['openid'] };
      });
      await noTenantApp.register(adminRoutes, { adminService, authzClient });
      await noTenantApp.ready();

      const response = await noTenantApp.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(response.statusCode).toBe(401);
      await noTenantApp.close();
    });
  });
});

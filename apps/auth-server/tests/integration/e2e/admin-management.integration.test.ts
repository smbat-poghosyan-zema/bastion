import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { createE2EApp, createMockAuthzClient, TEST_TENANT_A, TEST_ADMIN_USER } from './helpers.js';
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '@bastion/auth-types';

import type { AdminService } from '../../../src/services/admin-service.js';
import type { FastifyInstance } from 'fastify';

function createMockAdminService(): AdminService {
  return {
    createUser: vi.fn().mockResolvedValue({
      id: 'user-created-1',
      email: 'newuser@example.com',
      displayName: 'New User',
      status: 'active',
      tenantId: TEST_TENANT_A,
      emailVerified: false,
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    }),
    getUser: vi.fn().mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      displayName: 'Test User',
      status: 'active',
      tenantId: TEST_TENANT_A,
    }),
    updateUser: vi.fn().mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      displayName: 'Updated Name',
      status: 'active',
      tenantId: TEST_TENANT_A,
    }),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    listUsers: vi.fn().mockResolvedValue({
      data: [
        { id: 'user-1', email: 'user@example.com', displayName: 'User 1', tenantId: TEST_TENANT_A },
        {
          id: 'user-2',
          email: 'user2@example.com',
          displayName: 'User 2',
          tenantId: TEST_TENANT_A,
        },
      ],
      pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
    }),
    createTenant: vi.fn().mockResolvedValue({
      id: 'tenant-new',
      name: 'New Tenant',
      slug: 'new-tenant',
      plan: 'free',
    }),
    getTenant: vi.fn().mockResolvedValue({
      id: TEST_TENANT_A,
      name: 'Test Tenant',
      slug: 'test-tenant',
      plan: 'pro',
    }),
    deleteTenant: vi.fn().mockResolvedValue(undefined),
    createClient: vi.fn().mockResolvedValue({
      id: 'client-new',
      name: 'New Client',
      type: 'web',
      tenantId: TEST_TENANT_A,
    }),
    getClient: vi.fn().mockResolvedValue({
      id: 'client-1',
      name: 'Test Client',
      type: 'spa',
      tenantId: TEST_TENANT_A,
    }),
    listClients: vi
      .fn()
      .mockResolvedValue([
        { id: 'client-1', name: 'Client 1', type: 'web', tenantId: TEST_TENANT_A },
      ]),
    deleteClient: vi.fn().mockResolvedValue(undefined),
    createRole: vi.fn().mockResolvedValue({
      id: 'role-new',
      name: 'editor',
      description: 'Can edit content',
      tenantId: TEST_TENANT_A,
      isSystem: false,
    }),
    getRole: vi.fn().mockResolvedValue({
      id: 'role-1',
      name: 'admin',
      description: 'Full access',
      tenantId: TEST_TENANT_A,
      isSystem: false,
    }),
    listRoles: vi.fn().mockResolvedValue([
      { id: 'role-1', name: 'admin', tenantId: TEST_TENANT_A, isSystem: true },
      { id: 'role-2', name: 'editor', tenantId: TEST_TENANT_A, isSystem: false },
    ]),
    deleteRole: vi.fn().mockResolvedValue(undefined),
    assignRole: vi.fn().mockResolvedValue(undefined),
    removeRole: vi.fn().mockResolvedValue(undefined),
    listUserRoles: vi
      .fn()
      .mockResolvedValue([
        { id: 'role-1', name: 'admin', tenantId: TEST_TENANT_A, isSystem: true },
      ]),
    createPermission: vi.fn().mockResolvedValue({
      id: 'perm-new',
      name: 'read:articles',
      resource: 'articles',
      action: 'read',
    }),
  };
}

describe('admin management (e2e integration)', () => {
  let app: FastifyInstance;
  let adminService: AdminService;
  let authzClient: ReturnType<typeof createMockAuthzClient>;

  beforeEach(async () => {
    adminService = createMockAdminService();
    authzClient = createMockAuthzClient(true);
    app = await createE2EApp({
      adminService,
      authzClient,
      authenticatedUser: TEST_ADMIN_USER,
      tenantId: TEST_TENANT_A,
      sessionId: 'session-admin',
    });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  // ─── User CRUD ──────────────────────────────────────────────────────────

  describe('user CRUD', () => {
    it('should create a user', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: {
          email: 'newuser@example.com',
          password: 'Str0ng!Passw0rd#2024',
          displayName: 'New User',
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data.email).toBe('newuser@example.com');
      expect(adminService.createUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'newuser@example.com' }),
        TEST_TENANT_A,
        TEST_ADMIN_USER.sub,
      );
    });

    it('should get a user by ID', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users/user-1',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.id).toBe('user-1');
    });

    it('should update a user', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/api/v1/admin/users/user-1',
        payload: { displayName: 'Updated Name' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.displayName).toBe('Updated Name');
    });

    it('should delete a user', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/admin/users/user-1',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
      expect(adminService.deleteUser).toHaveBeenCalledWith(
        'user-1',
        TEST_TENANT_A,
        TEST_ADMIN_USER.sub,
      );
    });

    it('should list users with pagination', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users?page=1&limit=20',
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data).toHaveLength(2);
      expect(body.pagination).toBeDefined();
      expect(body.pagination.page).toBe(1);
    });

    it('should list roles for a user', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users/user-1/roles',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toHaveLength(1);
    });

    it('should return 409 on duplicate email', async () => {
      vi.mocked(adminService.createUser).mockRejectedValueOnce(
        new ConflictError('Email is already registered in this tenant.', 'ADMIN_EMAIL_EXISTS'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: {
          email: 'existing@example.com',
          password: 'Str0ng!Passw0rd#2024',
          displayName: 'Dup',
        },
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('ADMIN_EMAIL_EXISTS');
    });

    it('should return 404 for non-existent user', async () => {
      vi.mocked(adminService.getUser).mockRejectedValueOnce(
        new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND'),
      );

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users/nonexistent',
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ─── Tenant CRUD ────────────────────────────────────────────────────────

  describe('tenant CRUD', () => {
    it('should create a tenant', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/tenants',
        payload: { name: 'New Tenant', slug: 'new-tenant' },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data.name).toBe('New Tenant');
    });

    it('should get a tenant by ID', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/tenants/${TEST_TENANT_A}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.id).toBe(TEST_TENANT_A);
    });

    it('should delete a tenant', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/api/v1/admin/tenants/${TEST_TENANT_A}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });

    it('should return 409 on duplicate tenant slug', async () => {
      vi.mocked(adminService.createTenant).mockRejectedValueOnce(
        new ConflictError('Tenant slug already exists.', 'ADMIN_TENANT_SLUG_EXISTS'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/tenants',
        payload: { name: 'Dup Tenant', slug: 'existing-slug' },
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('ADMIN_TENANT_SLUG_EXISTS');
    });
  });

  // ─── Client CRUD ────────────────────────────────────────────────────────

  describe('client CRUD', () => {
    it('should create a client application', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'New Client',
          type: 'web',
          redirectUris: ['https://app.example.com/callback'],
          allowedScopes: ['openid', 'profile'],
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data.name).toBe('New Client');
    });

    it('should get a client by ID', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/clients/client-1',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.id).toBe('client-1');
    });

    it('should list clients', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/clients',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toHaveLength(1);
    });

    it('should delete a client', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/admin/clients/client-1',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });
  });

  // ─── Role CRUD ──────────────────────────────────────────────────────────

  describe('role CRUD', () => {
    it('should create a role', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/roles',
        payload: { name: 'editor', description: 'Can edit content' },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data.name).toBe('editor');
    });

    it('should get a role by ID', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/roles/role-1',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.id).toBe('role-1');
    });

    it('should list roles', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/roles',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toHaveLength(2);
    });

    it('should delete a role', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/admin/roles/role-1',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });

    it('should reject deleting a system role', async () => {
      vi.mocked(adminService.deleteRole).mockRejectedValueOnce(
        new ValidationError('System roles cannot be deleted.', [], 'ADMIN_SYSTEM_ROLE'),
      );

      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/admin/roles/system-role-1',
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('ADMIN_SYSTEM_ROLE');
    });
  });

  // ─── Role Assignment ────────────────────────────────────────────────────

  describe('role assignment', () => {
    it('should assign a role to a user', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/roles/assign',
        payload: {
          userId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          roleId: 'f1e2d3c4-b5a6-4978-8d6c-5e4f3a2b1c0d',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });

    it('should remove a role from a user', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/roles/remove',
        payload: {
          userId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          roleId: 'f1e2d3c4-b5a6-4978-8d6c-5e4f3a2b1c0d',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });
  });

  // ─── Permissions ────────────────────────────────────────────────────────

  describe('permissions', () => {
    it('should create a permission', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/permissions',
        payload: {
          name: 'read:articles',
          description: 'Can read articles',
          resource: 'articles',
          action: 'read',
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data.name).toBe('read:articles');
    });

    it('should reject invalid action', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/permissions',
        payload: {
          name: 'invalid-perm',
          resource: 'articles',
          action: 'nuke',
        },
      });

      expect(res.statusCode).toBe(401);
    });
  });

  // ─── Authorization Checks (OpenFGA) ────────────────────────────────────

  describe('authorization enforcement', () => {
    it('should return 403 when user lacks permission', async () => {
      const restrictedAuthz = createMockAuthzClient(false);
      const restrictedApp = await createE2EApp({
        adminService,
        authzClient: restrictedAuthz,
        authenticatedUser: TEST_ADMIN_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-restricted',
      });
      await restrictedApp.ready();

      const res = await restrictedApp.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('AUTHZ_PERMISSION_DENIED');

      await restrictedApp.close();
    });

    it('should check correct permission for each endpoint', async () => {
      // WHY: Each route calls checkPermission which first checks platform admin
      // (relation: 'admin', object: 'system:platform'). Returning false for that
      // ensures the actual permission check fires and can be asserted.
      vi.mocked(authzClient.check)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      await app.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: {
          email: 'x@example.com',
          password: 'Str0ng!Passw0rd#2024',
          displayName: 'X',
        },
      });
      expect(authzClient.check).toHaveBeenCalledWith(
        expect.objectContaining({ relation: 'can_manage_users' }),
      );

      vi.mocked(authzClient.check).mockClear();
      vi.mocked(authzClient.check)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      await app.inject({ method: 'GET', url: '/api/v1/admin/users' });
      expect(authzClient.check).toHaveBeenCalledWith(
        expect.objectContaining({ relation: 'can_read_users' }),
      );

      vi.mocked(authzClient.check).mockClear();
      vi.mocked(authzClient.check)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'C',
          type: 'web',
          redirectUris: ['https://a.com/cb'],
          allowedScopes: ['openid'],
        },
      });
      expect(authzClient.check).toHaveBeenCalledWith(
        expect.objectContaining({ relation: 'can_manage_clients' }),
      );
    });

    it('should require authentication for all admin endpoints', async () => {
      const noAuthApp = await createE2EApp({
        adminService,
        authzClient,
        authenticatedUser: null,
        tenantId: TEST_TENANT_A,
        sessionId: null,
      });
      await noAuthApp.ready();

      const endpoints = [
        { method: 'GET' as const, url: '/api/v1/admin/users' },
        { method: 'POST' as const, url: '/api/v1/admin/users' },
        { method: 'GET' as const, url: '/api/v1/admin/roles' },
        { method: 'GET' as const, url: '/api/v1/admin/clients' },
      ];

      for (const endpoint of endpoints) {
        const res = await noAuthApp.inject({
          method: endpoint.method,
          url: endpoint.url,
          payload:
            endpoint.method === 'POST'
              ? { email: 'x@example.com', password: 'Str0ng!Passw0rd#2024', displayName: 'X' }
              : undefined,
        });

        expect(res.statusCode).toBe(401);
        expect(res.json().error.code).toBe('AUTH_REQUIRED');
      }

      await noAuthApp.close();
    });
  });

  // ─── Audit Logging ──────────────────────────────────────────────────────

  describe('audit trail', () => {
    it('should pass actor ID to service methods for audit logging', async () => {
      await app.inject({
        method: 'POST',
        url: '/api/v1/admin/users',
        payload: {
          email: 'audit@example.com',
          password: 'Str0ng!Passw0rd#2024',
          displayName: 'Audit User',
        },
      });

      expect(adminService.createUser).toHaveBeenCalledWith(
        expect.any(Object),
        TEST_TENANT_A,
        TEST_ADMIN_USER.sub,
      );
    });

    it('should pass actor ID on delete operations', async () => {
      await app.inject({
        method: 'DELETE',
        url: '/api/v1/admin/users/user-to-delete',
      });

      expect(adminService.deleteUser).toHaveBeenCalledWith(
        'user-to-delete',
        TEST_TENANT_A,
        TEST_ADMIN_USER.sub,
      );
    });
  });
});

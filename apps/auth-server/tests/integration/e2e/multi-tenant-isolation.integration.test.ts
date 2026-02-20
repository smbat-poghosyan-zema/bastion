import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  createE2EApp,
  createMockSessionStore,
  TOKEN_RESPONSE,
  TEST_TENANT_A,
  TEST_TENANT_B,
  TEST_USER_ID,
  TEST_REGULAR_USER,
  TEST_ADMIN_USER,
  createMockAuthzClient,
} from './helpers.js';
import { AuthenticationError, NotFoundError } from '@bastion/auth-types';

import type { AuthService } from '../../../src/services/auth-service.js';
import type { AdminService } from '../../../src/services/admin-service.js';
import type { FastifyInstance } from 'fastify';

function createMockAuthService(): AuthService {
  return {
    signUp: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    signIn: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    refreshTokens: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    revokeToken: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    requestPasswordReset: vi.fn().mockResolvedValue(null),
    resetPassword: vi.fn().mockResolvedValue(undefined),
    verifyEmail: vi.fn().mockResolvedValue(undefined),
    registerTenant: vi.fn().mockResolvedValue({
      tokens: { accessToken: 'at-jwt', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'rt-raw' },
      tenant: { id: 'tenant-new', name: 'Acme Corp', slug: 'acme-corp', plan: 'free' },
      user: { id: 'user-new', email: 'admin@acme.com', displayName: 'Admin', emailVerified: false },
    }),
  };
}

function createMockAdminService(): AdminService {
  return {
    createUser: vi.fn().mockResolvedValue({
      id: 'new-user-id',
      email: 'user@example.com',
      displayName: 'Test User',
      tenantId: TEST_TENANT_A,
    }),
    getUser: vi.fn().mockImplementation(async (userId: string, tenantId: string) => {
      if (tenantId === TEST_TENANT_B) {
        throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
      }
      return { id: userId, email: 'user@example.com', tenantId };
    }),
    updateUser: vi.fn().mockResolvedValue({ id: 'user-1', email: 'updated@example.com' }),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    listUsers: vi.fn().mockResolvedValue({
      data: [{ id: 'user-1', email: 'user@example.com', tenantId: TEST_TENANT_A }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
    createTenant: vi.fn().mockResolvedValue({
      id: TEST_TENANT_B,
      name: 'Tenant B',
      slug: 'tenant-b',
    }),
    getTenant: vi.fn().mockResolvedValue({
      id: TEST_TENANT_A,
      name: 'Tenant A',
      slug: 'tenant-a',
    }),
    deleteTenant: vi.fn().mockResolvedValue(undefined),
    createClient: vi.fn().mockResolvedValue({
      id: 'client-1',
      name: 'Test Client',
      tenantId: TEST_TENANT_A,
    }),
    getClient: vi.fn().mockImplementation(async (clientId: string, tenantId: string) => {
      if (tenantId === TEST_TENANT_B) {
        throw new NotFoundError('Client application not found.', 'ADMIN_CLIENT_NOT_FOUND');
      }
      return { id: clientId, name: 'Test Client', tenantId };
    }),
    listClients: vi.fn().mockResolvedValue([]),
    deleteClient: vi.fn().mockResolvedValue(undefined),
    createRole: vi.fn().mockResolvedValue({
      id: 'role-1',
      name: 'editor',
      tenantId: TEST_TENANT_A,
    }),
    getRole: vi.fn().mockImplementation(async (roleId: string, tenantId: string) => {
      if (tenantId === TEST_TENANT_B) {
        throw new NotFoundError('Role not found.', 'ADMIN_ROLE_NOT_FOUND');
      }
      return { id: roleId, name: 'editor', tenantId };
    }),
    listRoles: vi.fn().mockResolvedValue([]),
    deleteRole: vi.fn().mockResolvedValue(undefined),
    assignRole: vi.fn().mockResolvedValue(undefined),
    removeRole: vi.fn().mockResolvedValue(undefined),
    listUserRoles: vi.fn().mockResolvedValue([]),
    createPermission: vi.fn().mockResolvedValue({
      id: 'perm-1',
      name: 'read:users',
      resource: 'users',
      action: 'read',
    }),
  };
}

describe('multi-tenant isolation (e2e integration)', () => {
  // ─── Auth Service Tenant Isolation ─────────────────────────────────────

  describe('auth routes tenant scoping', () => {
    let app: FastifyInstance;
    let authService: AuthService;

    beforeEach(async () => {
      authService = createMockAuthService();
      app = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should pass tenant ID to sign-in service', async () => {
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(authService.signIn).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'user@example.com' }),
        TEST_TENANT_A,
        expect.any(String),
        expect.any(String),
      );
    });

    it('should pass tenant ID to sign-up service', async () => {
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: {
          email: 'new@example.com',
          password: 'Str0ng!Passw0rd#2024',
          displayName: 'New User',
        },
      });

      expect(authService.signUp).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'new@example.com' }),
        TEST_TENANT_A,
        expect.any(String),
        expect.any(String),
      );
    });

    it('should pass tenant ID to refresh tokens service', async () => {
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'some-token' },
      });

      expect(authService.refreshTokens).toHaveBeenCalledWith('some-token', TEST_TENANT_A);
    });

    it('should reject requests without tenant context', async () => {
      const noTenantApp = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: null,
        sessionId: 'session-1',
      });
      await noTenantApp.ready();

      const res = await noTenantApp.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('AUTH_TENANT_REQUIRED');

      await noTenantApp.close();
    });
  });

  // ─── Admin Routes Cross-Tenant Blocking ────────────────────────────────

  describe('admin routes cross-tenant access blocked', () => {
    let appTenantA: FastifyInstance;
    let appTenantB: FastifyInstance;
    let adminService: AdminService;
    let authzClient: ReturnType<typeof createMockAuthzClient>;

    beforeEach(async () => {
      adminService = createMockAdminService();
      authzClient = createMockAuthzClient(true);

      appTenantA = await createE2EApp({
        adminService,
        authzClient,
        authenticatedUser: TEST_ADMIN_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-admin-a',
      });
      await appTenantA.ready();

      appTenantB = await createE2EApp({
        adminService,
        authzClient,
        authenticatedUser: TEST_ADMIN_USER,
        tenantId: TEST_TENANT_B,
        sessionId: 'session-admin-b',
      });
      await appTenantB.ready();
    });

    afterEach(async () => {
      await appTenantA.close();
      await appTenantB.close();
    });

    it('should return 404 when querying a user from a different tenant', async () => {
      const res = await appTenantB.inject({
        method: 'GET',
        url: '/api/v1/admin/users/user-1',
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('ADMIN_USER_NOT_FOUND');
    });

    it('should return 404 when querying a client from a different tenant', async () => {
      const res = await appTenantB.inject({
        method: 'GET',
        url: '/api/v1/admin/clients/client-1',
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('ADMIN_CLIENT_NOT_FOUND');
    });

    it('should return 404 when querying a role from a different tenant', async () => {
      const res = await appTenantB.inject({
        method: 'GET',
        url: '/api/v1/admin/roles/role-1',
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('ADMIN_ROLE_NOT_FOUND');
    });

    it('should scope user listing to the request tenant', async () => {
      await appTenantA.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(adminService.listUsers).toHaveBeenCalledWith(TEST_TENANT_A, 1, 20);
    });

    it('should scope client listing to the request tenant', async () => {
      await appTenantA.inject({
        method: 'GET',
        url: '/api/v1/admin/clients',
      });

      expect(adminService.listClients).toHaveBeenCalledWith(TEST_TENANT_A);
    });
  });

  // ─── Session Store Tenant Isolation ────────────────────────────────────

  describe('session store tenant isolation', () => {
    it('should only list sessions for the correct tenant', async () => {
      const sessionStore = createMockSessionStore();

      const app = await createE2EApp({
        sessionStore,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/sessions',
      });

      expect(res.statusCode).toBe(200);
      expect(sessionStore.listForUser).toHaveBeenCalledWith(TEST_USER_ID, TEST_TENANT_A);

      await app.close();
    });

    it('should scope session destroy-all to the correct tenant', async () => {
      const sessionStore = createMockSessionStore();

      const app = await createE2EApp({
        sessionStore,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/sessions',
      });

      expect(res.statusCode).toBe(200);
      expect(sessionStore.destroyAllForUser).toHaveBeenCalledWith(TEST_USER_ID, TEST_TENANT_A);

      await app.close();
    });
  });

  // ─── Authorization Check Scoping ───────────────────────────────────────

  describe('authorization check includes tenant scope', () => {
    it('should check permissions against the correct tenant object', async () => {
      const adminService = createMockAdminService();
      // WHY: Use false so the platform admin bypass does not trigger,
      // allowing the actual permission check to fire for assertion.
      const authzClient = createMockAuthzClient(false);
      // WHY: First call is platform admin check (false), second is the actual perm check (true)
      vi.mocked(authzClient.check)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      const app = await createE2EApp({
        adminService,
        authzClient,
        authenticatedUser: TEST_ADMIN_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-admin',
      });
      await app.ready();

      await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(authzClient.check).toHaveBeenCalledWith({
        user: `user:${TEST_ADMIN_USER.sub}`,
        relation: 'can_read_users',
        object: `tenant:${TEST_TENANT_A}`,
      });

      await app.close();
    });
  });
});

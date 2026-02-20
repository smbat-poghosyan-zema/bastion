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
  listTenants: vi.fn(),
  deleteAllSessionsByUser: vi.fn(),
  revokeAllTokensByUser: vi.fn(),
}));

const authDb = await import('@bastion/auth-db');
const findUserById = vi.mocked(authDb.findUserById);
const findUserByEmail = vi.mocked(authDb.findUserByEmail);
const insertUser = vi.mocked(authDb.insertUser);
const updateUser = vi.mocked(authDb.updateUser);
const deleteUser = vi.mocked(authDb.deleteUser);
const listUsersByTenant = vi.mocked(authDb.listUsersByTenant);
const findTenantById = vi.mocked(authDb.findTenantById);
const findTenantBySlug = vi.mocked(authDb.findTenantBySlug);
const insertTenant = vi.mocked(authDb.insertTenant);
const updateTenantDb = vi.mocked(authDb.updateTenant);
const deleteTenant = vi.mocked(authDb.deleteTenant);
const findClientAppById = vi.mocked(authDb.findClientAppById);
const findClientAppsByTenant = vi.mocked(authDb.findClientAppsByTenant);
const insertClientApp = vi.mocked(authDb.insertClientApp);
const deleteClientApp = vi.mocked(authDb.deleteClientApp);
const findRoleById = vi.mocked(authDb.findRoleById);
const findRolesByTenant = vi.mocked(authDb.findRolesByTenant);
const insertRole = vi.mocked(authDb.insertRole);
const deleteRole = vi.mocked(authDb.deleteRole);
const assignRoleToUser = vi.mocked(authDb.assignRoleToUser);
const removeRoleFromUser = vi.mocked(authDb.removeRoleFromUser);
const findRolesByUser = vi.mocked(authDb.findRolesByUser);
const insertPermission = vi.mocked(authDb.insertPermission);
const insertCredential = vi.mocked(authDb.insertCredential);
const insertAuditLog = vi.mocked(authDb.insertAuditLog);
const listTenantsDb = vi.mocked(authDb.listTenants);

const TENANT_ID = 'tenant-123';
const ACTOR_ID = 'admin-456';
const USER_ID = 'user-789';
const ROLE_ID = 'role-abc';
const CLIENT_ID = 'client-def';

function mockUser(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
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

function mockTenant(overrides: Record<string, unknown> = {}) {
  return {
    id: TENANT_ID,
    name: 'Test Tenant',
    slug: 'test-tenant',
    plan: 'free' as const,
    settings: { features: {} },
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

function mockClientApp(overrides: Record<string, unknown> = {}) {
  return {
    id: CLIENT_ID,
    clientSecret: 'secret-123',
    name: 'Test App',
    type: 'web' as const,
    redirectUris: ['https://example.com/callback'],
    allowedScopes: ['openid', 'profile'],
    tenantId: TENANT_ID,
    settings: {
      refreshTokenEnabled: true,
      refreshTokenTTL: 604800,
      accessTokenTTL: 900,
      dpopRequired: false,
      mfaRequired: false,
      allowedGrantTypes: ['authorization_code', 'refresh_token'],
    },
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

function mockRole(overrides: Record<string, unknown> = {}) {
  return {
    id: ROLE_ID,
    tenantId: TENANT_ID,
    name: 'admin',
    description: 'Administrator role',
    isSystem: false,
    createdAt: new Date('2024-01-01T00:00:00Z'),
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

describe('AdminService', () => {
  let deps: ReturnType<typeof createMockDeps>;
  let adminService: AdminService;

  beforeEach(() => {
    vi.clearAllMocks();
    deps = createMockDeps();
    adminService = createAdminService(deps);
    insertAuditLog.mockResolvedValue({} as never);
  });

  // ─── Users ──────────────────────────────────────────────────────────────

  describe('createUser', () => {
    it('should create a user and write OpenFGA tuple when email is unique', async () => {
      findUserByEmail.mockResolvedValue(undefined);
      insertUser.mockResolvedValue(mockUser());
      insertCredential.mockResolvedValue({} as never);

      const result = await adminService.createUser(
        {
          email: 'user@example.com',
          password: 'StrongP@ss123!',
          displayName: 'Test User',
          status: 'active',
          emailVerified: false,
          metadata: {},
        },
        TENANT_ID,
        ACTOR_ID,
      );

      expect(result).toHaveProperty('id', USER_ID);
      expect(result).toHaveProperty('email', 'user@example.com');
      expect(insertUser).toHaveBeenCalled();
      expect(insertCredential).toHaveBeenCalled();
      expect(deps.authzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'member',
        object: `tenant:${TENANT_ID}`,
      });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw ConflictError when email already exists', async () => {
      findUserByEmail.mockResolvedValue(mockUser());

      await expect(
        adminService.createUser(
          {
            email: 'user@example.com',
            password: 'StrongP@ss123!',
            displayName: 'Test User',
            status: 'active',
            emailVerified: false,
            metadata: {},
          },
          TENANT_ID,
          ACTOR_ID,
        ),
      ).rejects.toThrow('Email is already registered in this tenant.');
    });

    it('should throw when password hashing fails', async () => {
      findUserByEmail.mockResolvedValue(undefined);
      deps.passwordService.hashPassword.mockResolvedValue({
        _tag: 'Err',
        error: { message: 'Policy violation' } as never,
      });

      await expect(
        adminService.createUser(
          {
            email: 'new@example.com',
            password: 'weak',
            displayName: 'User',
            status: 'active',
            emailVerified: false,
            metadata: {},
          },
          TENANT_ID,
          ACTOR_ID,
        ),
      ).rejects.toBeDefined();
    });
  });

  describe('getUser', () => {
    it('should return a user when found in the correct tenant', async () => {
      findUserById.mockResolvedValue(mockUser());

      const result = await adminService.getUser(USER_ID, TENANT_ID);

      expect(result).toHaveProperty('id', USER_ID);
      expect(result).toHaveProperty('email', 'user@example.com');
    });

    it('should throw NotFoundError when user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(adminService.getUser(USER_ID, TENANT_ID)).rejects.toThrow('User not found.');
    });

    it('should throw NotFoundError when user belongs to a different tenant', async () => {
      findUserById.mockResolvedValue(mockUser({ tenantId: 'other-tenant' }));

      await expect(adminService.getUser(USER_ID, TENANT_ID)).rejects.toThrow('User not found.');
    });
  });

  describe('updateUser', () => {
    it('should update and return the user when found', async () => {
      findUserById.mockResolvedValue(mockUser());
      updateUser.mockResolvedValue(mockUser({ displayName: 'Updated Name' }));

      const result = await adminService.updateUser(
        USER_ID,
        { displayName: 'Updated Name' },
        TENANT_ID,
        ACTOR_ID,
      );

      expect(result).toHaveProperty('displayName', 'Updated Name');
      expect(updateUser).toHaveBeenCalledWith(expect.anything(), USER_ID, {
        displayName: 'Updated Name',
      });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw NotFoundError when user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(
        adminService.updateUser(USER_ID, { displayName: 'New' }, TENANT_ID, ACTOR_ID),
      ).rejects.toThrow('User not found.');
    });

    it('should throw NotFoundError when user belongs to a different tenant', async () => {
      findUserById.mockResolvedValue(mockUser({ tenantId: 'other-tenant' }));

      await expect(
        adminService.updateUser(USER_ID, { displayName: 'New' }, TENANT_ID, ACTOR_ID),
      ).rejects.toThrow('User not found.');
    });

    it('should throw NotFoundError when update returns undefined', async () => {
      findUserById.mockResolvedValue(mockUser());
      updateUser.mockResolvedValue(undefined);

      await expect(
        adminService.updateUser(USER_ID, { displayName: 'New' }, TENANT_ID, ACTOR_ID),
      ).rejects.toThrow('User not found.');
    });
  });

  describe('deleteUser', () => {
    it('should delete user and remove OpenFGA tuple', async () => {
      findUserById.mockResolvedValue(mockUser());
      deleteUser.mockResolvedValue(mockUser());

      await adminService.deleteUser(USER_ID, TENANT_ID, ACTOR_ID);

      expect(deleteUser).toHaveBeenCalledWith(expect.anything(), USER_ID);
      expect(deps.authzClient.deleteTuple).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'member',
        object: `tenant:${TENANT_ID}`,
      });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw NotFoundError when user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(adminService.deleteUser(USER_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'User not found.',
      );
    });

    it('should throw NotFoundError when user belongs to a different tenant', async () => {
      findUserById.mockResolvedValue(mockUser({ tenantId: 'other-tenant' }));

      await expect(adminService.deleteUser(USER_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'User not found.',
      );
    });
  });

  describe('listUsers', () => {
    it('should return paginated list of users', async () => {
      listUsersByTenant.mockResolvedValue([mockUser(), mockUser({ id: 'user-2' })]);

      const result = await adminService.listUsers(TENANT_ID, 1, 20);

      expect(result.data).toHaveLength(2);
      expect(result.pagination.page).toBe(1);
      expect(result.pagination.limit).toBe(20);
    });

    it('should indicate more pages when there are more results than limit', async () => {
      const users = Array.from({ length: 3 }, (_, i) => mockUser({ id: `user-${i}` }));
      listUsersByTenant.mockResolvedValue(users);

      const result = await adminService.listUsers(TENANT_ID, 1, 2);

      expect(result.data).toHaveLength(2);
      expect(result.pagination.total).toBeGreaterThan(2);
    });

    it('should return empty list when no users exist', async () => {
      listUsersByTenant.mockResolvedValue([]);

      const result = await adminService.listUsers(TENANT_ID, 1, 20);

      expect(result.data).toHaveLength(0);
      expect(result.pagination.total).toBe(0);
    });
  });

  // ─── Tenants ────────────────────────────────────────────────────────────

  describe('createTenant', () => {
    it('should create a tenant when slug is unique', async () => {
      findTenantBySlug.mockResolvedValue(undefined);
      insertTenant.mockResolvedValue(mockTenant());

      const result = await adminService.createTenant(
        { name: 'Test Tenant', slug: 'test-tenant', plan: 'free', settings: { features: {} } },
        ACTOR_ID,
      );

      expect(result).toHaveProperty('id', TENANT_ID);
      expect(result).toHaveProperty('slug', 'test-tenant');
      expect(insertTenant).toHaveBeenCalled();
      expect(deps.authzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${ACTOR_ID}`,
        relation: 'member',
        object: `tenant:${TENANT_ID}`,
      });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw ConflictError when slug already exists', async () => {
      findTenantBySlug.mockResolvedValue(mockTenant());

      await expect(
        adminService.createTenant(
          { name: 'Test', slug: 'test-tenant', plan: 'free', settings: { features: {} } },
          ACTOR_ID,
        ),
      ).rejects.toThrow('Tenant slug already exists.');
    });
  });

  describe('getTenant', () => {
    it('should return a tenant when found', async () => {
      findTenantById.mockResolvedValue(mockTenant());

      const result = await adminService.getTenant(TENANT_ID);

      expect(result).toHaveProperty('id', TENANT_ID);
    });

    it('should throw NotFoundError when tenant does not exist', async () => {
      findTenantById.mockResolvedValue(undefined);

      await expect(adminService.getTenant(TENANT_ID)).rejects.toThrow('Tenant not found.');
    });
  });

  describe('deleteTenant', () => {
    it('should delete a tenant when found', async () => {
      findTenantById.mockResolvedValue(mockTenant());
      deleteTenant.mockResolvedValue(mockTenant());

      await adminService.deleteTenant(TENANT_ID, ACTOR_ID);

      expect(deleteTenant).toHaveBeenCalledWith(expect.anything(), TENANT_ID);
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw NotFoundError when tenant does not exist', async () => {
      findTenantById.mockResolvedValue(undefined);

      await expect(adminService.deleteTenant(TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'Tenant not found.',
      );
    });
  });

  // ─── Update Tenant ──────────────────────────────────────────────────────

  describe('updateTenant', () => {
    it('should update and return the tenant when found', async () => {
      findTenantById.mockResolvedValue(mockTenant());
      updateTenantDb.mockResolvedValue(mockTenant({ name: 'Updated Tenant', plan: 'pro' }));

      const result = await adminService.updateTenant(
        TENANT_ID,
        { name: 'Updated Tenant', plan: 'pro' },
        ACTOR_ID,
      );

      expect(result).toHaveProperty('name', 'Updated Tenant');
      expect(updateTenantDb).toHaveBeenCalledWith(expect.anything(), TENANT_ID, {
        name: 'Updated Tenant',
        plan: 'pro',
      });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw NotFoundError when tenant does not exist', async () => {
      findTenantById.mockResolvedValue(undefined);

      await expect(
        adminService.updateTenant(TENANT_ID, { name: 'New' }, ACTOR_ID),
      ).rejects.toThrow('Tenant not found.');
    });

    it('should throw NotFoundError when update returns undefined', async () => {
      findTenantById.mockResolvedValue(mockTenant());
      updateTenantDb.mockResolvedValue(undefined);

      await expect(
        adminService.updateTenant(TENANT_ID, { name: 'New' }, ACTOR_ID),
      ).rejects.toThrow('Tenant not found.');
    });

    it('should strip undefined values before calling database', async () => {
      findTenantById.mockResolvedValue(mockTenant());
      updateTenantDb.mockResolvedValue(mockTenant());

      await adminService.updateTenant(TENANT_ID, { name: 'Test' }, ACTOR_ID);

      const callArgs = updateTenantDb.mock.calls[0];
      expect(callArgs).toBeDefined();
      // WHY: only 'name' should be passed, not undefined keys
      expect(callArgs![2]).toEqual({ name: 'Test' });
    });
  });

  // ─── Current User ──────────────────────────────────────────────────────

  describe('getCurrentUser', () => {
    it('should return the user when found', async () => {
      findUserById.mockResolvedValue(mockUser());
      findRolesByUser.mockResolvedValue([]);

      const result = await adminService.getCurrentUser(USER_ID);

      expect(result).toHaveProperty('id', USER_ID);
      expect(result).toHaveProperty('email', 'user@example.com');
    });

    it('should throw NotFoundError when user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(adminService.getCurrentUser(USER_ID)).rejects.toThrow('User not found.');
    });
  });

  // ─── User Tenants ──────────────────────────────────────────────────────

  describe('getUserTenants', () => {
    it('should return tenants from OpenFGA when available', async () => {
      // WHY: Return false for platform admin check so the OpenFGA listObjects path is taken
      deps.authzClient.check = vi.fn().mockResolvedValue(false);
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.listObjects = vi.fn().mockResolvedValue([`tenant:${TENANT_ID}`]);
      findTenantById.mockResolvedValue(mockTenant());

      const result = await adminService.getUserTenants(USER_ID);

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('id', TENANT_ID);
      expect(deps.authzClient.listObjects).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'member',
        type: 'tenant',
      });
    });

    it('should filter out null tenants from OpenFGA results', async () => {
      deps.authzClient.check = vi.fn().mockResolvedValue(false);
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.listObjects = vi.fn().mockResolvedValue([
        `tenant:${TENANT_ID}`,
        'tenant:nonexistent-id',
      ]);
      findTenantById.mockImplementation(async (_db, id) => {
        if (id === TENANT_ID) return mockTenant();
        return undefined;
      });

      const result = await adminService.getUserTenants(USER_ID);

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('id', TENANT_ID);
    });

    it('should fallback to primary tenant when OpenFGA is unavailable', async () => {
      deps.authzClient.check = vi.fn().mockResolvedValue(false);
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.listObjects = vi.fn().mockRejectedValue(new Error('OpenFGA unavailable'));
      findTenantById.mockResolvedValue(mockTenant());

      const result = await adminService.getUserTenants(USER_ID);

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('id', TENANT_ID);
    });

    it('should return empty array when OpenFGA fails and primary tenant not found', async () => {
      deps.authzClient.check = vi.fn().mockResolvedValue(false);
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.listObjects = vi.fn().mockRejectedValue(new Error('OpenFGA unavailable'));
      findTenantById.mockResolvedValue(undefined);

      const result = await adminService.getUserTenants(USER_ID);

      expect(result).toHaveLength(0);
    });

    it('should throw NotFoundError when user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(adminService.getUserTenants(USER_ID)).rejects.toThrow('User not found.');
    });

    it('should return multiple tenants when user is member of several', async () => {
      deps.authzClient.check = vi.fn().mockResolvedValue(false);
      const secondTenantId = 'tenant-second';
      findUserById.mockResolvedValue(mockUser());
      deps.authzClient.listObjects = vi.fn().mockResolvedValue([
        `tenant:${TENANT_ID}`,
        `tenant:${secondTenantId}`,
      ]);
      findTenantById.mockImplementation(async (_db, id) => {
        if (id === TENANT_ID) return mockTenant();
        if (id === secondTenantId) return mockTenant({ id: secondTenantId, slug: 'second' });
        return undefined;
      });

      const result = await adminService.getUserTenants(USER_ID);

      expect(result).toHaveLength(2);
    });

    it('should return all tenants when user is a platform admin', async () => {
      deps.authzClient.check = vi.fn().mockResolvedValue(true);
      findUserById.mockResolvedValue(mockUser());
      listTenantsDb.mockResolvedValue([mockTenant(), mockTenant({ id: 'tenant-2', slug: 'two' })]);

      const result = await adminService.getUserTenants(USER_ID);

      expect(result).toHaveLength(2);
      expect(deps.authzClient.check).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'admin',
        object: 'system:platform',
      });
    });
  });

  // ─── Clients ────────────────────────────────────────────────────────────

  describe('createClient', () => {
    it('should create a client application with provided settings', async () => {
      insertClientApp.mockResolvedValue(mockClientApp());

      const result = await adminService.createClient(
        {
          name: 'Test App',
          type: 'web',
          redirectUris: ['https://example.com/callback'],
          allowedScopes: ['openid', 'profile'],
          settings: {
            refreshTokenEnabled: true,
            refreshTokenTTL: 604800,
            accessTokenTTL: 900,
            dpopRequired: false,
            mfaRequired: false,
            allowedGrantTypes: ['authorization_code', 'refresh_token'],
          },
        },
        TENANT_ID,
        ACTOR_ID,
      );

      expect(result).toHaveProperty('id', CLIENT_ID);
      expect(result).toHaveProperty('name', 'Test App');
      // SECURITY: client secret should not be in the response
      expect(result).not.toHaveProperty('clientSecret');
      expect(insertClientApp).toHaveBeenCalled();
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should create a client with default settings when none provided', async () => {
      insertClientApp.mockResolvedValue(mockClientApp());

      await adminService.createClient(
        {
          name: 'Test App',
          type: 'spa',
          redirectUris: ['https://example.com/callback'],
          allowedScopes: ['openid'],
        },
        TENANT_ID,
        ACTOR_ID,
      );

      const insertCall = insertClientApp.mock.calls[0];
      expect(insertCall).toBeDefined();
      const insertData = insertCall![1] as Record<string, unknown>;
      expect(insertData).toHaveProperty('settings');
    });
  });

  describe('getClient', () => {
    it('should return a client when found in the correct tenant', async () => {
      findClientAppById.mockResolvedValue(mockClientApp());

      const result = await adminService.getClient(CLIENT_ID, TENANT_ID);

      expect(result).toHaveProperty('id', CLIENT_ID);
    });

    it('should throw NotFoundError when client does not exist', async () => {
      findClientAppById.mockResolvedValue(undefined);

      await expect(adminService.getClient(CLIENT_ID, TENANT_ID)).rejects.toThrow(
        'Client application not found.',
      );
    });

    it('should throw NotFoundError when client belongs to a different tenant', async () => {
      findClientAppById.mockResolvedValue(mockClientApp({ tenantId: 'other-tenant' }));

      await expect(adminService.getClient(CLIENT_ID, TENANT_ID)).rejects.toThrow(
        'Client application not found.',
      );
    });
  });

  describe('listClients', () => {
    it('should return all clients for a tenant', async () => {
      findClientAppsByTenant.mockResolvedValue([mockClientApp()]);

      const result = await adminService.listClients(TENANT_ID);

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('id', CLIENT_ID);
    });

    it('should return empty array when no clients exist', async () => {
      findClientAppsByTenant.mockResolvedValue([]);

      const result = await adminService.listClients(TENANT_ID);

      expect(result).toHaveLength(0);
    });
  });

  describe('deleteClient', () => {
    it('should delete a client when found in the correct tenant', async () => {
      findClientAppById.mockResolvedValue(mockClientApp());
      deleteClientApp.mockResolvedValue(mockClientApp());

      await adminService.deleteClient(CLIENT_ID, TENANT_ID, ACTOR_ID);

      expect(deleteClientApp).toHaveBeenCalledWith(expect.anything(), CLIENT_ID);
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw NotFoundError when client does not exist', async () => {
      findClientAppById.mockResolvedValue(undefined);

      await expect(adminService.deleteClient(CLIENT_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'Client application not found.',
      );
    });

    it('should throw NotFoundError when client belongs to a different tenant', async () => {
      findClientAppById.mockResolvedValue(mockClientApp({ tenantId: 'other-tenant' }));

      await expect(adminService.deleteClient(CLIENT_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'Client application not found.',
      );
    });
  });

  // ─── Roles ──────────────────────────────────────────────────────────────

  describe('createRole', () => {
    it('should create a role and log the action', async () => {
      insertRole.mockResolvedValue(mockRole());

      const result = await adminService.createRole(
        'admin',
        'Administrator role',
        TENANT_ID,
        ACTOR_ID,
      );

      expect(result).toHaveProperty('id', ROLE_ID);
      expect(result).toHaveProperty('name', 'admin');
      expect(insertRole).toHaveBeenCalled();
      expect(insertAuditLog).toHaveBeenCalled();
    });
  });

  describe('getRole', () => {
    it('should return a role when found in the correct tenant', async () => {
      findRoleById.mockResolvedValue(mockRole());

      const result = await adminService.getRole(ROLE_ID, TENANT_ID);

      expect(result).toHaveProperty('id', ROLE_ID);
    });

    it('should throw NotFoundError when role does not exist', async () => {
      findRoleById.mockResolvedValue(undefined);

      await expect(adminService.getRole(ROLE_ID, TENANT_ID)).rejects.toThrow('Role not found.');
    });

    it('should throw NotFoundError when role belongs to a different tenant', async () => {
      findRoleById.mockResolvedValue(mockRole({ tenantId: 'other-tenant' }));

      await expect(adminService.getRole(ROLE_ID, TENANT_ID)).rejects.toThrow('Role not found.');
    });
  });

  describe('listRoles', () => {
    it('should return all roles for a tenant', async () => {
      findRolesByTenant.mockResolvedValue([mockRole()]);

      const result = await adminService.listRoles(TENANT_ID);

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('name', 'admin');
    });
  });

  describe('deleteRole', () => {
    it('should delete a non-system role', async () => {
      findRoleById.mockResolvedValue(mockRole());
      deleteRole.mockResolvedValue(mockRole());

      await adminService.deleteRole(ROLE_ID, TENANT_ID, ACTOR_ID);

      expect(deleteRole).toHaveBeenCalledWith(expect.anything(), ROLE_ID);
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw ValidationError when trying to delete a system role', async () => {
      findRoleById.mockResolvedValue(mockRole({ isSystem: true }));

      await expect(adminService.deleteRole(ROLE_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'System roles cannot be deleted.',
      );
    });

    it('should throw NotFoundError when role does not exist', async () => {
      findRoleById.mockResolvedValue(undefined);

      await expect(adminService.deleteRole(ROLE_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'Role not found.',
      );
    });

    it('should throw NotFoundError when role belongs to a different tenant', async () => {
      findRoleById.mockResolvedValue(mockRole({ tenantId: 'other-tenant' }));

      await expect(adminService.deleteRole(ROLE_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'Role not found.',
      );
    });
  });

  // ─── Role Assignment ────────────────────────────────────────────────────

  describe('assignRole', () => {
    it('should assign a role to a user and write OpenFGA tuple', async () => {
      findUserById.mockResolvedValue(mockUser());
      findRoleById.mockResolvedValue(mockRole());
      assignRoleToUser.mockResolvedValue(undefined);

      await adminService.assignRole(USER_ID, ROLE_ID, TENANT_ID, ACTOR_ID);

      expect(assignRoleToUser).toHaveBeenCalledWith(expect.anything(), USER_ID, ROLE_ID);
      expect(deps.authzClient.writeTuple).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'admin',
        object: `tenant:${TENANT_ID}`,
      });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw NotFoundError when user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(adminService.assignRole(USER_ID, ROLE_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'User not found.',
      );
    });

    it('should throw NotFoundError when user belongs to a different tenant', async () => {
      findUserById.mockResolvedValue(mockUser({ tenantId: 'other-tenant' }));

      await expect(adminService.assignRole(USER_ID, ROLE_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'User not found.',
      );
    });

    it('should throw NotFoundError when role does not exist', async () => {
      findUserById.mockResolvedValue(mockUser());
      findRoleById.mockResolvedValue(undefined);

      await expect(adminService.assignRole(USER_ID, ROLE_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'Role not found.',
      );
    });

    it('should throw NotFoundError when role belongs to a different tenant', async () => {
      findUserById.mockResolvedValue(mockUser());
      findRoleById.mockResolvedValue(mockRole({ tenantId: 'other-tenant' }));

      await expect(adminService.assignRole(USER_ID, ROLE_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'Role not found.',
      );
    });
  });

  describe('removeRole', () => {
    it('should remove a role from a user and delete OpenFGA tuple', async () => {
      findUserById.mockResolvedValue(mockUser());
      findRoleById.mockResolvedValue(mockRole());
      removeRoleFromUser.mockResolvedValue(undefined);

      await adminService.removeRole(USER_ID, ROLE_ID, TENANT_ID, ACTOR_ID);

      expect(removeRoleFromUser).toHaveBeenCalledWith(expect.anything(), USER_ID, ROLE_ID);
      expect(deps.authzClient.deleteTuple).toHaveBeenCalledWith({
        user: `user:${USER_ID}`,
        relation: 'admin',
        object: `tenant:${TENANT_ID}`,
      });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw NotFoundError when user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(adminService.removeRole(USER_ID, ROLE_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'User not found.',
      );
    });

    it('should throw NotFoundError when role does not exist', async () => {
      findUserById.mockResolvedValue(mockUser());
      findRoleById.mockResolvedValue(undefined);

      await expect(adminService.removeRole(USER_ID, ROLE_ID, TENANT_ID, ACTOR_ID)).rejects.toThrow(
        'Role not found.',
      );
    });
  });

  describe('listUserRoles', () => {
    it('should return roles assigned to a user', async () => {
      findUserById.mockResolvedValue(mockUser());
      findRolesByUser.mockResolvedValue([{ role: mockRole() }]);

      const result = await adminService.listUserRoles(USER_ID, TENANT_ID);

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('name', 'admin');
    });

    it('should throw NotFoundError when user does not exist', async () => {
      findUserById.mockResolvedValue(undefined);

      await expect(adminService.listUserRoles(USER_ID, TENANT_ID)).rejects.toThrow(
        'User not found.',
      );
    });

    it('should throw NotFoundError when user belongs to a different tenant', async () => {
      findUserById.mockResolvedValue(mockUser({ tenantId: 'other-tenant' }));

      await expect(adminService.listUserRoles(USER_ID, TENANT_ID)).rejects.toThrow(
        'User not found.',
      );
    });
  });

  // ─── Permissions ────────────────────────────────────────────────────────

  describe('createPermission', () => {
    it('should create a permission and return it', async () => {
      insertPermission.mockResolvedValue({
        id: 'perm-1',
        name: 'users:read',
        description: 'Read users',
        resource: 'users',
        action: 'read' as const,
      });

      const result = await adminService.createPermission(
        'users:read',
        'Read users',
        'users',
        'read',
        ACTOR_ID,
      );

      expect(result).toHaveProperty('id', 'perm-1');
      expect(result).toHaveProperty('name', 'users:read');
      expect(result).toHaveProperty('action', 'read');
      expect(insertPermission).toHaveBeenCalled();
    });
  });
});

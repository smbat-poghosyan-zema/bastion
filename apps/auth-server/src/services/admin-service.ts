import {
  findUserById,
  findUserByEmail,
  insertUser,
  updateUser,
  deleteUser,
  listUsersByTenant,
  findTenantById,
  findTenantBySlug,
  insertTenant,
  updateTenant as updateTenantDb,
  deleteTenant,
  listTenants,
  findClientAppById,
  findClientAppsByTenant,
  insertClientApp,
  deleteClientApp,
  findRoleById,
  findRolesByTenant,
  insertRole,
  deleteRole,
  assignRoleToUser,
  removeRoleFromUser,
  findRolesByUser,
  insertPermission,
  insertCredential,
  insertAuditLog,
  deleteAllSessionsByUser,
  revokeAllTokensByUser,
  countAllUsers,
  countAllClients,
  countAllRoles,
  countAllSessions,
  countAllTenants,
  listAllUsers,
  findClientWithTenant,
  listAllClients,
} from '@bastion/auth-db';
import { NotFoundError, ConflictError, ValidationError, AuthorizationError } from '@bastion/auth-types';

import type { AuthzClient } from '@bastion/auth-authz';
import type { PasswordService } from '@bastion/auth-core';
import type {
  AdminCreateUserRequest,
  AdminUpdateUserRequest,
  AdminCreateTenantRequest,
  AdminUpdateTenantRequest,
  AdminCreateClientRequest,
  PaginatedResponse,
} from '@bastion/auth-types';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** Minimal logger interface for structured logging within the admin service. */
export interface AdminLogger {
  readonly info: (obj: Record<string, unknown>, msg: string) => void;
  readonly warn: (obj: Record<string, unknown>, msg: string) => void;
}

/** No-op logger used when no logger is provided. */
const NOOP_LOGGER: AdminLogger = {
  info: () => {},
  warn: () => {},
};

/** Dependencies required by the admin service. */
export interface AdminServiceDeps {
  readonly db: NodePgDatabase;
  readonly passwordService: PasswordService;
  readonly authzClient: AuthzClient;
  readonly logger?: AdminLogger;
}

/** Public API of the admin service. */
export interface AdminService {
  /**
   * Creates a new user within a tenant.
   *
   * @param request - User creation data
   * @param tenantId - Tenant context
   * @param actorId - The admin user performing the action
   * @returns The created user
   * @throws {ConflictError} If email already exists in tenant
   */
  readonly createUser: (
    request: AdminCreateUserRequest,
    tenantId: string,
    actorId: string,
  ) => Promise<Record<string, unknown>>;

  /**
   * Retrieves a user by ID within a tenant.
   *
   * @param userId - The user ID
   * @param tenantId - Tenant context
   * @returns The user record
   * @throws {NotFoundError} If user is not found or belongs to a different tenant
   */
  readonly getUser: (userId: string, tenantId: string) => Promise<Record<string, unknown>>;

  /**
   * Updates a user by ID.
   *
   * @param userId - The user ID
   * @param request - Partial update data
   * @param tenantId - Tenant context
   * @param actorId - The admin user performing the action
   * @returns The updated user
   * @throws {NotFoundError} If user is not found or belongs to a different tenant
   */
  readonly updateUser: (
    userId: string,
    request: AdminUpdateUserRequest,
    tenantId: string,
    actorId: string,
  ) => Promise<Record<string, unknown>>;

  /**
   * Deletes a user by ID.
   *
   * @param userId - The user ID
   * @param tenantId - Tenant context
   * @param actorId - The admin user performing the action
   * @throws {NotFoundError} If user is not found or belongs to a different tenant
   */
  readonly deleteUser: (userId: string, tenantId: string, actorId: string) => Promise<void>;

  /**
   * Lists users within a tenant with pagination.
   *
   * @param tenantId - Tenant context
   * @param page - Page number (1-based)
   * @param limit - Items per page
   * @returns Paginated user list
   */
  readonly listUsers: (
    tenantId: string,
    page: number,
    limit: number,
  ) => Promise<PaginatedResponse<Record<string, unknown>>>;

  /**
   * Creates a new tenant.
   *
   * @param request - Tenant creation data
   * @param actorId - The admin user performing the action
   * @returns The created tenant
   * @throws {ConflictError} If tenant slug already exists
   */
  readonly createTenant: (
    request: AdminCreateTenantRequest,
    actorId: string,
  ) => Promise<Record<string, unknown>>;

  /**
   * Retrieves a tenant by ID.
   *
   * @param tenantId - The tenant ID
   * @returns The tenant record
   * @throws {NotFoundError} If tenant is not found
   */
  readonly getTenant: (tenantId: string) => Promise<Record<string, unknown>>;

  /**
   * Updates a tenant by ID.
   *
   * @param tenantId - The tenant ID
   * @param request - Partial update data
   * @param actorId - The admin user performing the action
   * @returns The updated tenant
   * @throws {NotFoundError} If tenant is not found
   */
  readonly updateTenant: (
    tenantId: string,
    request: AdminUpdateTenantRequest,
    actorId: string,
  ) => Promise<Record<string, unknown>>;

  /**
   * Deletes a tenant by ID.
   *
   * @param tenantId - The tenant ID
   * @param actorId - The admin user performing the action
   * @throws {NotFoundError} If tenant is not found
   */
  readonly deleteTenant: (tenantId: string, actorId: string) => Promise<void>;

  /**
   * Retrieves the current authenticated user by ID.
   *
   * @param userId - The authenticated user's ID
   * @returns The user record
   * @throws {NotFoundError} If user is not found
   */
  readonly getCurrentUser: (userId: string) => Promise<Record<string, unknown>>;

  /**
   * Retrieves all tenants the user is a member of via OpenFGA.
   * Falls back to the user's primary tenant if OpenFGA is unavailable.
   *
   * @param userId - The user's ID
   * @returns Array of tenant records
   */
  readonly getUserTenants: (userId: string) => Promise<readonly Record<string, unknown>[]>;

  /**
   * Lists tenants with pagination.
   *
   * @param page - Page number (1-based)
   * @param limit - Items per page
   * @returns Paginated tenant list
   */
  readonly listTenants: (
    page: number,
    limit: number,
  ) => Promise<PaginatedResponse<Record<string, unknown>>>;

  /**
   * Creates a new client application within a tenant.
   *
   * @param request - Client creation data
   * @param tenantId - Tenant context
   * @param actorId - The admin user performing the action
   * @returns The created client application
   */
  readonly createClient: (
    request: AdminCreateClientRequest,
    tenantId: string,
    actorId: string,
  ) => Promise<Record<string, unknown>>;

  /**
   * Retrieves a client application by ID within a tenant.
   *
   * @param clientId - The client app ID
   * @param tenantId - Tenant context
   * @returns The client application
   * @throws {NotFoundError} If client is not found or belongs to a different tenant
   */
  readonly getClient: (clientId: string, tenantId: string) => Promise<Record<string, unknown>>;

  /**
   * Lists client applications within a tenant.
   *
   * @param tenantId - Tenant context
   * @returns Array of client applications
   */
  readonly listClients: (tenantId: string) => Promise<readonly Record<string, unknown>[]>;

  /**
   * Deletes a client application by ID.
   *
   * @param clientId - The client app ID
   * @param tenantId - Tenant context
   * @param actorId - The admin user performing the action
   * @throws {NotFoundError} If client is not found or belongs to a different tenant
   */
  readonly deleteClient: (clientId: string, tenantId: string, actorId: string) => Promise<void>;

  /**
   * Creates a new role within a tenant.
   *
   * @param name - Role name
   * @param description - Role description
   * @param tenantId - Tenant context
   * @param actorId - The admin user performing the action
   * @returns The created role
   */
  readonly createRole: (
    name: string,
    description: string,
    tenantId: string,
    actorId: string,
  ) => Promise<Record<string, unknown>>;

  /**
   * Retrieves a role by ID within a tenant.
   *
   * @param roleId - The role ID
   * @param tenantId - Tenant context
   * @returns The role record
   * @throws {NotFoundError} If role is not found or belongs to a different tenant
   */
  readonly getRole: (roleId: string, tenantId: string) => Promise<Record<string, unknown>>;

  /**
   * Lists roles within a tenant.
   *
   * @param tenantId - Tenant context
   * @returns Array of roles
   */
  readonly listRoles: (tenantId: string) => Promise<readonly Record<string, unknown>[]>;

  /**
   * Deletes a role by ID.
   *
   * @param roleId - The role ID
   * @param tenantId - Tenant context
   * @param actorId - The admin user performing the action
   * @throws {NotFoundError} If role is not found or belongs to a different tenant
   * @throws {ValidationError} If role is a system role
   */
  readonly deleteRole: (roleId: string, tenantId: string, actorId: string) => Promise<void>;

  /**
   * Assigns a role to a user, writing the relationship to OpenFGA.
   *
   * @param userId - The user ID
   * @param roleId - The role ID
   * @param tenantId - Tenant context
   * @param actorId - The admin user performing the action
   * @throws {NotFoundError} If user or role is not found
   */
  readonly assignRole: (
    userId: string,
    roleId: string,
    tenantId: string,
    actorId: string,
  ) => Promise<void>;

  /**
   * Removes a role from a user, deleting the relationship from OpenFGA.
   *
   * @param userId - The user ID
   * @param roleId - The role ID
   * @param tenantId - Tenant context
   * @param actorId - The admin user performing the action
   * @throws {NotFoundError} If user or role is not found
   */
  readonly removeRole: (
    userId: string,
    roleId: string,
    tenantId: string,
    actorId: string,
  ) => Promise<void>;

  /**
   * Lists roles assigned to a user.
   *
   * @param userId - The user ID
   * @param tenantId - Tenant context
   * @returns Array of roles
   * @throws {NotFoundError} If user is not found
   */
  readonly listUserRoles: (
    userId: string,
    tenantId: string,
  ) => Promise<readonly Record<string, unknown>[]>;

  /**
   * Creates a new permission.
   *
   * @param name - Permission name
   * @param description - Permission description
   * @param resource - Resource this permission applies to
   * @param action - Action type (read, write, delete, manage)
   * @param actorId - The admin user performing the action
   * @returns The created permission
   */
  readonly createPermission: (
    name: string,
    description: string,
    resource: string,
    action: 'read' | 'write' | 'delete' | 'manage',
    actorId: string,
  ) => Promise<Record<string, unknown>>;

  /**
   * Checks whether a user is a platform admin via OpenFGA.
   *
   * @param userId - The user ID to check
   * @returns Whether the user is a platform admin
   */
  readonly checkIsPlatformAdmin: (userId: string) => Promise<boolean>;

  /**
   * Promotes a user to platform admin by writing an OpenFGA tuple.
   *
   * @param targetUserId - The user to promote
   * @param actorId - The admin user performing the action
   * @returns The enriched user record with isPlatformAdmin: true
   * @throws {NotFoundError} If target user is not found
   * @throws {ConflictError} If user is already a platform admin
   */
  readonly promoteToPlatformAdmin: (
    targetUserId: string,
    actorId: string,
  ) => Promise<Record<string, unknown>>;

  /**
   * Demotes a platform admin by deleting the OpenFGA tuple.
   *
   * @param targetUserId - The user to demote
   * @param actorId - The admin user performing the action
   * @returns The enriched user record with isPlatformAdmin: false
   * @throws {NotFoundError} If target user is not found
   * @throws {ConflictError} If user is not a platform admin
   * @throws {AuthorizationError} If actor tries to demote themselves
   */
  readonly demotePlatformAdmin: (
    targetUserId: string,
    actorId: string,
  ) => Promise<Record<string, unknown>>;

  /**
   * Retrieves platform-wide statistics (counts across all tenants).
   *
   * @returns Object containing totalUsers, totalClients, totalRoles, totalSessions, totalTenants
   */
  readonly getPlatformStats: () => Promise<Record<string, unknown>>;

  /**
   * Lists all users across all tenants with tenant metadata, paginated.
   *
   * @param page - Page number (1-based)
   * @param limit - Items per page
   * @returns Paginated user list with tenant name/slug
   */
  readonly listPlatformUsers: (
    page: number,
    limit: number,
  ) => Promise<PaginatedResponse<Record<string, unknown>>>;

  /**
   * Retrieves a single client application by ID across all tenants with tenant metadata.
   *
   * @param clientId - The client app ID
   * @returns The client application with tenant name/slug
   * @throws {NotFoundError} If client is not found
   */
  readonly getPlatformClient: (clientId: string) => Promise<Record<string, unknown>>;

  /**
   * Lists all client applications across all tenants with tenant metadata, paginated.
   *
   * @param page - Page number (1-based)
   * @param limit - Items per page
   * @returns Paginated client list with tenant name/slug
   */
  readonly listPlatformClients: (
    page: number,
    limit: number,
  ) => Promise<PaginatedResponse<Record<string, unknown>>>;
}

/**
 * Creates the admin service with CRUD operations and OpenFGA integration.
 *
 * @param deps - Service dependencies
 * @returns An AdminService instance
 */
export function createAdminService(deps: AdminServiceDeps): AdminService {
  const { db, passwordService, authzClient, logger = NOOP_LOGGER } = deps;

  async function createUserOp(
    request: AdminCreateUserRequest,
    tenantId: string,
    actorId: string,
  ): Promise<Record<string, unknown>> {
    const existing = await findUserByEmail(db, tenantId, request.email);
    if (existing !== undefined) {
      throw new ConflictError('Email is already registered in this tenant.', 'ADMIN_EMAIL_EXISTS');
    }

    const hashResult = await passwordService.hashPassword(request.password);
    if (hashResult._tag === 'Err') {
      throw hashResult.error;
    }

    const user = await insertUser(db, {
      email: request.email,
      displayName: request.displayName,
      tenantId,
      status: request.status,
      emailVerified: request.emailVerified,
      metadata: request.metadata,
    });

    await insertCredential(db, {
      userId: user.id,
      type: 'password',
      data: { hash: hashResult.value },
    });

    // SECURITY: Write user-tenant relationship to OpenFGA
    await authzClient.writeTuple({
      user: `user:${user.id}`,
      relation: 'member',
      object: `tenant:${tenantId}`,
    });

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.user.created',
      resource: 'user',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { targetUserId: user.id },
    });

    return sanitizeUser(user);
  }

  async function getUserOp(userId: string, tenantId: string): Promise<Record<string, unknown>> {
    const user = await findUserById(db, userId);
    if (user === undefined || user.tenantId !== tenantId) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }
    const isPlatformAdmin = await checkIsPlatformAdminOp(userId);
    return { ...sanitizeUser(user), isPlatformAdmin };
  }

  async function updateUserOp(
    userId: string,
    request: AdminUpdateUserRequest,
    tenantId: string,
    actorId: string,
  ): Promise<Record<string, unknown>> {
    const existing = await findUserById(db, userId);
    if (existing === undefined || existing.tenantId !== tenantId) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    // WHY: exactOptionalPropertyTypes requires we strip undefined values before passing to Drizzle
    const updateData: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(request)) {
      if (value !== undefined) {
        updateData[key] = value;
      }
    }
    const updated = await updateUser(db, userId, updateData);
    if (updated === undefined) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.user.updated',
      resource: 'user',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { targetUserId: userId, changes: Object.keys(request) },
    });

    return sanitizeUser(updated);
  }

  async function deleteUserOp(userId: string, tenantId: string, actorId: string): Promise<void> {
    const existing = await findUserById(db, userId);
    if (existing === undefined || existing.tenantId !== tenantId) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    await deleteUser(db, userId);

    // SECURITY: Remove user-tenant relationship from OpenFGA
    await authzClient.deleteTuple({
      user: `user:${userId}`,
      relation: 'member',
      object: `tenant:${tenantId}`,
    });

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.user.deleted',
      resource: 'user',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { targetUserId: userId },
    });
  }

  async function listUsersOp(
    tenantId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    const offset = (page - 1) * limit;
    const rows = await listUsersByTenant(db, tenantId, limit + 1, offset);

    // WHY: We fetch limit+1 to determine if there are more pages without a COUNT query
    const hasMore = rows.length > limit;
    const data = (hasMore ? rows.slice(0, limit) : rows).map(sanitizeUser);

    // WHY: Approximate total using page info to avoid expensive COUNT
    const total = hasMore ? offset + limit + 1 : offset + rows.length;
    const totalPages = Math.ceil(total / limit);

    return {
      data,
      pagination: { page, limit, total, totalPages },
    };
  }

  async function createTenantOp(
    request: AdminCreateTenantRequest,
    actorId: string,
  ): Promise<Record<string, unknown>> {
    const existingSlug = await findTenantBySlug(db, request.slug);
    if (existingSlug !== undefined) {
      throw new ConflictError('Tenant slug already exists.', 'ADMIN_TENANT_SLUG_EXISTS');
    }

    const tenant = await insertTenant(db, {
      name: request.name,
      slug: request.slug,
      plan: request.plan,
      settings: request.settings,
    });

    // SECURITY: Write creator-tenant relationship to OpenFGA so platform admin can access the new tenant
    await authzClient.writeTuple({
      user: `user:${actorId}`,
      relation: 'member',
      object: `tenant:${tenant.id}`,
    });

    await insertAuditLog(db, {
      tenantId: tenant.id,
      userId: actorId,
      action: 'admin.tenant.created',
      resource: 'tenant',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { slug: tenant.slug },
    });

    return sanitizeTenant(tenant);
  }

  async function getTenantOp(tenantId: string): Promise<Record<string, unknown>> {
    const tenant = await findTenantById(db, tenantId);
    if (tenant === undefined) {
      throw new NotFoundError('Tenant not found.', 'ADMIN_TENANT_NOT_FOUND');
    }
    return sanitizeTenant(tenant);
  }

  async function updateTenantOp(
    tenantId: string,
    request: AdminUpdateTenantRequest,
    actorId: string,
  ): Promise<Record<string, unknown>> {
    const existing = await findTenantById(db, tenantId);
    if (existing === undefined) {
      throw new NotFoundError('Tenant not found.', 'ADMIN_TENANT_NOT_FOUND');
    }

    // WHY: exactOptionalPropertyTypes requires we strip undefined values before passing to Drizzle
    const updateData: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(request)) {
      if (value !== undefined) {
        updateData[key] = value;
      }
    }
    const updated = await updateTenantDb(db, tenantId, updateData);
    if (updated === undefined) {
      throw new NotFoundError('Tenant not found.', 'ADMIN_TENANT_NOT_FOUND');
    }

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.tenant.updated',
      resource: 'tenant',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { changes: Object.keys(request) },
    });

    return sanitizeTenant(updated);
  }

  async function getCurrentUserOp(userId: string): Promise<Record<string, unknown>> {
    const user = await findUserById(db, userId);
    if (user === undefined) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    // SECURITY: Check OpenFGA for platform admin status (not tenant-scoped role)
    const isPlatformAdmin = await checkIsPlatformAdminOp(userId);
    const sanitized = sanitizeUser(user);

    return {
      ...sanitized,
      platformRole: isPlatformAdmin ? 'platform_admin' : undefined,
    };
  }

  async function getUserTenantsOp(userId: string): Promise<readonly Record<string, unknown>[]> {
    const user = await findUserById(db, userId);
    if (user === undefined) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    // WHY: Platform admins can access all tenants, so return them all
    const isPlatformAdmin = await checkIsPlatformAdminOp(userId);
    if (isPlatformAdmin) {
      const allTenants = await listTenants(db, 1000, 0);
      return allTenants.map(sanitizeTenant);
    }

    try {
      const objects = await authzClient.listObjects({
        user: `user:${userId}`,
        relation: 'member',
        type: 'tenant',
      });

      // WHY: listObjects returns "tenant:<uuid>" strings; extract UUIDs
      const tenantIds = objects.map((obj) => obj.replace('tenant:', ''));

      const tenantRecords: Record<string, unknown>[] = [];
      for (const tid of tenantIds) {
        const tenant = await findTenantById(db, tid);
        if (tenant !== undefined) {
          tenantRecords.push(sanitizeTenant(tenant));
        }
      }

      return tenantRecords;
    } catch {
      // WHY: Fallback to user's primary tenant when OpenFGA is unavailable
      const primaryTenant = await findTenantById(db, user.tenantId);
      if (primaryTenant === undefined) {
        return [];
      }
      return [sanitizeTenant(primaryTenant)];
    }
  }

  async function deleteTenantOp(tenantId: string, actorId: string): Promise<void> {
    const tenant = await findTenantById(db, tenantId);
    if (tenant === undefined) {
      throw new NotFoundError('Tenant not found.', 'ADMIN_TENANT_NOT_FOUND');
    }

    // SECURITY: Insert audit log before deleting tenant to avoid FK constraint
    // violation (audit_logs.tenant_id references tenants.id).
    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.tenant.deleted',
      resource: 'tenant',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { slug: tenant.slug },
    });

    await deleteTenant(db, tenantId);
  }

  async function listTenantsOp(
    page: number,
    limit: number,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    const offset = (page - 1) * limit;
    const rows = await listTenants(db, limit + 1, offset);

    // WHY: We fetch limit+1 to determine if there are more pages without a COUNT query
    const hasMore = rows.length > limit;
    const data = (hasMore ? rows.slice(0, limit) : rows).map(sanitizeTenant);

    // WHY: Approximate total using page info to avoid expensive COUNT
    const total = hasMore ? offset + limit + 1 : offset + rows.length;
    const totalPages = Math.ceil(total / limit);

    return {
      data,
      pagination: { page, limit, total, totalPages },
    };
  }

  async function createClientOp(
    request: AdminCreateClientRequest,
    tenantId: string,
    actorId: string,
  ): Promise<Record<string, unknown>> {
    const client = await insertClientApp(db, {
      name: request.name,
      type: request.type,
      redirectUris: request.redirectUris,
      allowedScopes: request.allowedScopes,
      tenantId,
      settings: request.settings ?? {
        refreshTokenEnabled: true,
        refreshTokenTTL: 604_800,
        accessTokenTTL: 900,
        dpopRequired: false,
        mfaRequired: false,
        allowedGrantTypes: ['authorization_code', 'refresh_token'],
      },
    });

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.client.created',
      resource: 'client',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { clientId: client.id, name: client.name },
    });

    return sanitizeClient(client);
  }

  async function getClientOp(clientId: string, tenantId: string): Promise<Record<string, unknown>> {
    const client = await findClientAppById(db, clientId);
    if (client === undefined || client.tenantId !== tenantId) {
      throw new NotFoundError('Client application not found.', 'ADMIN_CLIENT_NOT_FOUND');
    }
    return sanitizeClient(client);
  }

  async function listClientsOp(tenantId: string): Promise<readonly Record<string, unknown>[]> {
    const clients = await findClientAppsByTenant(db, tenantId);
    return clients.map(sanitizeClient);
  }

  async function deleteClientOp(
    clientId: string,
    tenantId: string,
    actorId: string,
  ): Promise<void> {
    const client = await findClientAppById(db, clientId);
    if (client === undefined || client.tenantId !== tenantId) {
      throw new NotFoundError('Client application not found.', 'ADMIN_CLIENT_NOT_FOUND');
    }

    await deleteClientApp(db, clientId);

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.client.deleted',
      resource: 'client',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { clientId, name: client.name },
    });
  }

  async function createRoleOp(
    name: string,
    description: string,
    tenantId: string,
    actorId: string,
  ): Promise<Record<string, unknown>> {
    const role = await insertRole(db, {
      name,
      description,
      tenantId,
    });

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.role.created',
      resource: 'role',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { roleId: role.id, name: role.name },
    });

    return sanitizeRole(role);
  }

  async function getRoleOp(roleId: string, tenantId: string): Promise<Record<string, unknown>> {
    const role = await findRoleById(db, roleId);
    if (role === undefined || role.tenantId !== tenantId) {
      throw new NotFoundError('Role not found.', 'ADMIN_ROLE_NOT_FOUND');
    }
    return sanitizeRole(role);
  }

  async function listRolesOp(tenantId: string): Promise<readonly Record<string, unknown>[]> {
    const roles = await findRolesByTenant(db, tenantId);
    return roles.map(sanitizeRole);
  }

  async function deleteRoleOp(roleId: string, tenantId: string, actorId: string): Promise<void> {
    const role = await findRoleById(db, roleId);
    if (role === undefined || role.tenantId !== tenantId) {
      throw new NotFoundError('Role not found.', 'ADMIN_ROLE_NOT_FOUND');
    }

    if (role.isSystem) {
      throw new ValidationError('System roles cannot be deleted.', [], 'ADMIN_SYSTEM_ROLE');
    }

    await deleteRole(db, roleId);

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.role.deleted',
      resource: 'role',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { roleId, name: role.name },
    });
  }

  async function assignRoleOp(
    userId: string,
    roleId: string,
    tenantId: string,
    actorId: string,
  ): Promise<void> {
    const user = await findUserById(db, userId);
    if (user === undefined || user.tenantId !== tenantId) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    const role = await findRoleById(db, roleId);
    if (role === undefined || role.tenantId !== tenantId) {
      throw new NotFoundError('Role not found.', 'ADMIN_ROLE_NOT_FOUND');
    }

    await assignRoleToUser(db, userId, roleId);

    // WHY: Role names are user-defined and may not exist as relations in the
    // OpenFGA model. The DB assignment is the source of truth; the FGA tuple
    // is best-effort for roles that match predefined model relations.
    try {
      await authzClient.writeTuple({
        user: `user:${userId}`,
        relation: role.name,
        object: `tenant:${tenantId}`,
      });
    } catch {
      // Expected when role.name is not a predefined relation in the FGA model
    }

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.role.assigned',
      resource: 'user_role',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { targetUserId: userId, roleId, roleName: role.name },
    });
  }

  async function removeRoleOp(
    userId: string,
    roleId: string,
    tenantId: string,
    actorId: string,
  ): Promise<void> {
    const user = await findUserById(db, userId);
    if (user === undefined || user.tenantId !== tenantId) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    const role = await findRoleById(db, roleId);
    if (role === undefined || role.tenantId !== tenantId) {
      throw new NotFoundError('Role not found.', 'ADMIN_ROLE_NOT_FOUND');
    }

    await removeRoleFromUser(db, userId, roleId);

    // WHY: Best-effort — role.name may not be a predefined FGA relation.
    try {
      await authzClient.deleteTuple({
        user: `user:${userId}`,
        relation: role.name,
        object: `tenant:${tenantId}`,
      });
    } catch {
      // Expected when role.name is not a predefined relation in the FGA model
    }

    await insertAuditLog(db, {
      tenantId,
      userId: actorId,
      action: 'admin.role.removed',
      resource: 'user_role',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { targetUserId: userId, roleId, roleName: role.name },
    });
  }

  async function listUserRolesOp(
    userId: string,
    tenantId: string,
  ): Promise<readonly Record<string, unknown>[]> {
    const user = await findUserById(db, userId);
    if (user === undefined || user.tenantId !== tenantId) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    const rows = await findRolesByUser(db, userId);
    return rows.map((row) => sanitizeRole(row.role));
  }

  async function createPermissionOp(
    name: string,
    description: string,
    resource: string,
    action: 'read' | 'write' | 'delete' | 'manage',
    _actorId: string,
  ): Promise<Record<string, unknown>> {
    const permission = await insertPermission(db, {
      name,
      description,
      resource,
      action,
    });

    return {
      id: permission.id,
      name: permission.name,
      description: permission.description,
      resource: permission.resource,
      action: permission.action,
    };
  }

  async function checkIsPlatformAdminOp(userId: string): Promise<boolean> {
    try {
      return await authzClient.check({
        user: `user:${userId}`,
        relation: 'admin',
        object: 'system:platform',
      });
    } catch {
      // SECURITY: Fail closed — treat authz errors as "not admin"
      return false;
    }
  }

  async function promoteToPlatformAdminOp(
    targetUserId: string,
    actorId: string,
  ): Promise<Record<string, unknown>> {
    const user = await findUserById(db, targetUserId);
    if (user === undefined) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    const alreadyAdmin = await checkIsPlatformAdminOp(targetUserId);
    if (alreadyAdmin) {
      throw new ConflictError('User is already a platform admin.', 'ALREADY_PLATFORM_ADMIN');
    }

    // SECURITY: Write platform admin tuple to OpenFGA
    await authzClient.writeTuple({
      user: `user:${targetUserId}`,
      relation: 'admin',
      object: 'system:platform',
    });

    await insertAuditLog(db, {
      tenantId: user.tenantId,
      userId: actorId,
      action: 'admin.user.promoted_platform_admin',
      resource: 'user',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { targetUserId, actorId },
    });

    return { ...sanitizeUser(user), isPlatformAdmin: true };
  }

  async function demotePlatformAdminOp(
    targetUserId: string,
    actorId: string,
  ): Promise<Record<string, unknown>> {
    if (targetUserId === actorId) {
      throw new AuthorizationError('Cannot demote yourself.', 'SELF_DEMOTION_DENIED');
    }

    const user = await findUserById(db, targetUserId);
    if (user === undefined) {
      throw new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND');
    }

    const isAdmin = await checkIsPlatformAdminOp(targetUserId);
    if (!isAdmin) {
      throw new ConflictError('User is not a platform admin.', 'NOT_PLATFORM_ADMIN');
    }

    // SECURITY: Delete platform admin tuple from OpenFGA
    await authzClient.deleteTuple({
      user: `user:${targetUserId}`,
      relation: 'admin',
      object: 'system:platform',
    });

    // SECURITY: Revoke all sessions and refresh tokens to force re-authentication.
    // Best-effort — demotion succeeds even if revocation fails.
    let sessionsRevoked = 0;
    let tokensRevoked = 0;
    try {
      sessionsRevoked = await deleteAllSessionsByUser(db, targetUserId);
      tokensRevoked = await revokeAllTokensByUser(db, targetUserId, 'admin');
      logger.info(
        { targetUserId, actorId, sessionsRevoked, tokensRevoked },
        'Revoked all sessions and refresh tokens after platform admin demotion',
      );
    } catch (err: unknown) {
      logger.warn(
        { targetUserId, actorId, err },
        'Failed to revoke sessions/tokens after platform admin demotion',
      );
    }

    await insertAuditLog(db, {
      tenantId: user.tenantId,
      userId: actorId,
      action: 'admin.user.demoted_platform_admin',
      resource: 'user',
      outcome: 'success',
      ipAddress: 'admin',
      userAgent: 'admin',
      metadata: { targetUserId, actorId, sessionsRevoked, tokensRevoked },
    });

    return { ...sanitizeUser(user), isPlatformAdmin: false };
  }

  async function getPlatformStatsOp(): Promise<Record<string, unknown>> {
    const [totalUsers, totalClients, totalRoles, totalSessions, totalTenants] = await Promise.all([
      countAllUsers(db),
      countAllClients(db),
      countAllRoles(db),
      countAllSessions(db),
      countAllTenants(db),
    ]);

    return { totalUsers, totalClients, totalRoles, totalSessions, totalTenants };
  }

  async function listPlatformUsersOp(
    page: number,
    limit: number,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    const result = await listAllUsers(db, page, limit);
    const totalPages = Math.ceil(result.total / limit);

    const data = result.rows.map((row) => ({
      ...sanitizeUser(row.user),
      tenantName: row.tenantName,
      tenantSlug: row.tenantSlug,
    }));

    return {
      data,
      pagination: { page, limit, total: result.total, totalPages },
    };
  }

  async function getPlatformClientOp(clientId: string): Promise<Record<string, unknown>> {
    const row = await findClientWithTenant(db, clientId);
    if (row === undefined) {
      throw new NotFoundError('Client application not found.', 'ADMIN_CLIENT_NOT_FOUND');
    }
    return {
      ...sanitizeClient(row.clientApp),
      tenantName: row.tenantName,
      tenantSlug: row.tenantSlug,
    };
  }

  async function listPlatformClientsOp(
    page: number,
    limit: number,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    const result = await listAllClients(db, page, limit);
    const totalPages = Math.ceil(result.total / limit);

    const data = result.rows.map((row) => ({
      ...sanitizeClient(row.clientApp),
      tenantName: row.tenantName,
      tenantSlug: row.tenantSlug,
    }));

    return {
      data,
      pagination: { page, limit, total: result.total, totalPages },
    };
  }

  return {
    createUser: createUserOp,
    getUser: getUserOp,
    updateUser: updateUserOp,
    deleteUser: deleteUserOp,
    listUsers: listUsersOp,
    createTenant: createTenantOp,
    getTenant: getTenantOp,
    updateTenant: updateTenantOp,
    deleteTenant: deleteTenantOp,
    getCurrentUser: getCurrentUserOp,
    getUserTenants: getUserTenantsOp,
    listTenants: listTenantsOp,
    createClient: createClientOp,
    getClient: getClientOp,
    listClients: listClientsOp,
    deleteClient: deleteClientOp,
    createRole: createRoleOp,
    getRole: getRoleOp,
    listRoles: listRolesOp,
    deleteRole: deleteRoleOp,
    assignRole: assignRoleOp,
    removeRole: removeRoleOp,
    listUserRoles: listUserRolesOp,
    createPermission: createPermissionOp,
    checkIsPlatformAdmin: checkIsPlatformAdminOp,
    promoteToPlatformAdmin: promoteToPlatformAdminOp,
    demotePlatformAdmin: demotePlatformAdminOp,
    getPlatformStats: getPlatformStatsOp,
    listPlatformUsers: listPlatformUsersOp,
    getPlatformClient: getPlatformClientOp,
    listPlatformClients: listPlatformClientsOp,
  };
}

/**
 * Strips sensitive fields from a user record before API response.
 *
 * @param user - Raw user record from database
 * @returns Sanitized user for API response
 */
function sanitizeUser(user: {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  avatarUrl: string | null;
  status: string;
  tenantId: string;
  metadata: unknown;
  createdAt: Date;
  updatedAt: Date;
}): Record<string, unknown> {
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    status: user.status,
    tenantId: user.tenantId,
    metadata: user.metadata,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

/**
 * Strips sensitive fields from a tenant record before API response.
 *
 * @param tenant - Raw tenant record from database
 * @returns Sanitized tenant for API response
 */
function sanitizeTenant(tenant: {
  id: string;
  name: string;
  slug: string;
  plan: string;
  settings: unknown;
  createdAt: Date;
  updatedAt: Date;
}): Record<string, unknown> {
  return {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    plan: tenant.plan,
    settings: tenant.settings,
    createdAt: tenant.createdAt.toISOString(),
    updatedAt: tenant.updatedAt.toISOString(),
  };
}

/**
 * Strips sensitive fields from a client application record before API response.
 *
 * @param client - Raw client app record from database
 * @returns Sanitized client for API response (secret omitted)
 */
function sanitizeClient(client: {
  id: string;
  name: string;
  type: string;
  redirectUris: string[];
  allowedScopes: string[];
  tenantId: string;
  settings: unknown;
  createdAt: Date;
  updatedAt: Date;
}): Record<string, unknown> {
  // SECURITY: Never expose client secret in admin API responses
  return {
    id: client.id,
    name: client.name,
    type: client.type,
    redirectUris: client.redirectUris,
    allowedScopes: client.allowedScopes,
    tenantId: client.tenantId,
    settings: client.settings,
    createdAt: client.createdAt.toISOString(),
    updatedAt: client.updatedAt.toISOString(),
  };
}

/**
 * Strips sensitive fields from a role record before API response.
 *
 * @param role - Raw role record from database
 * @returns Sanitized role for API response
 */
function sanitizeRole(role: {
  id: string;
  name: string;
  description: string;
  tenantId: string;
  isSystem: boolean;
  createdAt: Date;
}): Record<string, unknown> {
  return {
    id: role.id,
    name: role.name,
    description: role.description,
    tenantId: role.tenantId,
    isSystem: role.isSystem,
    createdAt: role.createdAt.toISOString(),
  };
}

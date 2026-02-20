import {
  adminCreateUserRequestSchema,
  adminUpdateUserRequestSchema,
  adminCreateTenantRequestSchema,
  adminUpdateTenantRequestSchema,
  adminCreateClientRequestSchema,
  adminAssignRoleRequestSchema,
  paginationSchema,
  AuthenticationError,
  AuthorizationError,
  API_VERSION,
} from '@bastion/auth-types';

import { requireAuth } from '../plugins/auth.js';

import type { AdminService } from '../services/admin-service.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';

/** Options for registering admin routes. */
export interface AdminRoutesOptions {
  readonly adminService: AdminService;
  readonly authzClient: AuthzClient;
}

/**
 * Registers all admin routes under /api/v1/admin.
 *
 * @param fastify - Fastify application instance
 * @param options - Route options containing injected admin service and authz client
 */
export const adminRoutes: FastifyPluginAsync<AdminRoutesOptions> = async (fastify, options) => {
  const { adminService, authzClient } = options;
  const prefix = `/api/${API_VERSION}/admin`;

  fastify.addHook('preHandler', requireAuth);

  // ─── Current User ("me") ─────────────────────────────────────────────────
  // WHY: Registered before /users/:id to avoid path collision

  fastify.get(`${prefix}/users/me`, async (request) => {
    const user = extractUser(request);
    const result = await adminService.getCurrentUser(user.sub);
    return { data: result };
  });

  fastify.get(`${prefix}/users/me/tenants`, async (request) => {
    const user = extractUser(request);
    const tenants = await adminService.getUserTenants(user.sub);
    return { data: tenants };
  });

  // ─── Users ────────────────────────────────────────────────────────────────

  fastify.post(`${prefix}/users`, async (request, reply) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_users', `tenant:${tenantId}`);

    const body = adminCreateUserRequestSchema.parse(request.body);
    const result = await adminService.createUser(body, tenantId, user.sub);

    reply.status(201);
    return { data: result };
  });

  fastify.get(`${prefix}/users`, async (request) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_read_users', `tenant:${tenantId}`);

    const query = paginationSchema.parse(request.query);
    return adminService.listUsers(tenantId, query.page, query.limit);
  });

  fastify.get(`${prefix}/users/:id`, async (request) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_read_users', `tenant:${tenantId}`);

    const { id } = request.params as { id: string };
    const result = await adminService.getUser(id, tenantId);
    return { data: result };
  });

  fastify.patch(`${prefix}/users/:id`, async (request) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_users', `tenant:${tenantId}`);

    const { id } = request.params as { id: string };
    const body = adminUpdateUserRequestSchema.parse(request.body);
    const result = await adminService.updateUser(id, body, tenantId, user.sub);
    return { data: result };
  });

  fastify.delete(`${prefix}/users/:id`, async (request, reply) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_users', `tenant:${tenantId}`);

    const { id } = request.params as { id: string };
    await adminService.deleteUser(id, tenantId, user.sub);

    reply.status(200);
    return { success: true };
  });

  fastify.get(`${prefix}/users/:id/roles`, async (request) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_read_users', `tenant:${tenantId}`);

    const { id } = request.params as { id: string };
    const roles = await adminService.listUserRoles(id, tenantId);
    return { data: roles };
  });

  // ─── Tenants ──────────────────────────────────────────────────────────────

  fastify.post(`${prefix}/tenants`, async (request, reply) => {
    const { user } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform');

    const body = adminCreateTenantRequestSchema.parse(request.body);
    const result = await adminService.createTenant(body, user.sub);

    reply.status(201);
    return { data: result };
  });

  fastify.get(`${prefix}/tenants`, async (request) => {
    const { user } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_read_tenants', 'system:platform');

    const query = paginationSchema.parse(request.query);
    return adminService.listTenants(query.page, query.limit);
  });

  fastify.get(`${prefix}/tenants/:id`, async (request) => {
    const { user } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_read_tenants', 'system:platform');

    const { id } = request.params as { id: string };
    const result = await adminService.getTenant(id);
    return { data: result };
  });

  fastify.patch(`${prefix}/tenants/:id`, async (request) => {
    const { user } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform');

    const { id } = request.params as { id: string };
    const body = adminUpdateTenantRequestSchema.parse(request.body);
    const result = await adminService.updateTenant(id, body, user.sub);
    return { data: result };
  });

  fastify.delete(`${prefix}/tenants/:id`, async (request, reply) => {
    const { user } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform');

    const { id } = request.params as { id: string };
    await adminService.deleteTenant(id, user.sub);

    reply.status(200);
    return { success: true };
  });

  // ─── Clients ──────────────────────────────────────────────────────────────

  fastify.post(`${prefix}/clients`, async (request, reply) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_clients', `tenant:${tenantId}`);

    const body = adminCreateClientRequestSchema.parse(request.body);
    const result = await adminService.createClient(body, tenantId, user.sub);

    reply.status(201);
    return { data: result };
  });

  fastify.get(`${prefix}/clients`, async (request) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_read_clients', `tenant:${tenantId}`);

    const clients = await adminService.listClients(tenantId);
    return { data: clients };
  });

  fastify.get(`${prefix}/clients/:id`, async (request) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_read_clients', `tenant:${tenantId}`);

    const { id } = request.params as { id: string };
    const result = await adminService.getClient(id, tenantId);
    return { data: result };
  });

  fastify.delete(`${prefix}/clients/:id`, async (request, reply) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_clients', `tenant:${tenantId}`);

    const { id } = request.params as { id: string };
    await adminService.deleteClient(id, tenantId, user.sub);

    reply.status(200);
    return { success: true };
  });

  // ─── Roles ────────────────────────────────────────────────────────────────

  fastify.post(`${prefix}/roles`, async (request, reply) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_roles', `tenant:${tenantId}`);

    const body = request.body as { name?: string; description?: string };
    if (typeof body.name !== 'string' || body.name.length === 0) {
      throw new AuthenticationError('Role name is required.', 'VALIDATION_ERROR');
    }
    const result = await adminService.createRole(
      body.name,
      typeof body.description === 'string' ? body.description : '',
      tenantId,
      user.sub,
    );

    reply.status(201);
    return { data: result };
  });

  fastify.get(`${prefix}/roles`, async (request) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_read_roles', `tenant:${tenantId}`);

    const roles = await adminService.listRoles(tenantId);
    return { data: roles };
  });

  fastify.get(`${prefix}/roles/:id`, async (request) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_read_roles', `tenant:${tenantId}`);

    const { id } = request.params as { id: string };
    const result = await adminService.getRole(id, tenantId);
    return { data: result };
  });

  fastify.delete(`${prefix}/roles/:id`, async (request, reply) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_roles', `tenant:${tenantId}`);

    const { id } = request.params as { id: string };
    await adminService.deleteRole(id, tenantId, user.sub);

    reply.status(200);
    return { success: true };
  });

  // ─── Role Assignment ──────────────────────────────────────────────────────

  fastify.post(`${prefix}/roles/assign`, async (request, reply) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_roles', `tenant:${tenantId}`);

    const body = adminAssignRoleRequestSchema.parse(request.body);
    await adminService.assignRole(body.userId, body.roleId, tenantId, user.sub);

    reply.status(200);
    return { success: true };
  });

  fastify.post(`${prefix}/roles/remove`, async (request, reply) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_roles', `tenant:${tenantId}`);

    const body = adminAssignRoleRequestSchema.parse(request.body);
    await adminService.removeRole(body.userId, body.roleId, tenantId, user.sub);

    reply.status(200);
    return { success: true };
  });

  // ─── Platform Admin ───────────────────────────────────────────────────────

  fastify.post(`${prefix}/users/:id/promote-platform-admin`, async (request) => {
    const { user } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform');

    const { id } = request.params as { id: string };
    const result = await adminService.promoteToPlatformAdmin(id, user.sub);
    return { data: result };
  });

  fastify.post(`${prefix}/users/:id/demote-platform-admin`, async (request) => {
    const { user } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform');

    const { id } = request.params as { id: string };
    const result = await adminService.demotePlatformAdmin(id, user.sub);
    return { data: result };
  });

  // ─── Permissions ──────────────────────────────────────────────────────────

  fastify.post(`${prefix}/permissions`, async (request, reply) => {
    const { user, tenantId } = extractContext(request);
    await checkPermission(authzClient, user.sub, 'can_manage_roles', `tenant:${tenantId}`);

    const body = request.body as {
      name?: string;
      description?: string;
      resource?: string;
      action?: string;
    };
    if (
      typeof body.name !== 'string' ||
      body.name.length === 0 ||
      typeof body.resource !== 'string' ||
      body.resource.length === 0 ||
      typeof body.action !== 'string'
    ) {
      throw new AuthenticationError(
        'Permission name, resource, and action are required.',
        'VALIDATION_ERROR',
      );
    }

    const validActions = ['read', 'write', 'delete', 'manage'] as const;
    if (!validActions.includes(body.action as (typeof validActions)[number])) {
      throw new AuthenticationError(
        'Action must be one of: read, write, delete, manage.',
        'VALIDATION_ERROR',
      );
    }

    const result = await adminService.createPermission(
      body.name,
      typeof body.description === 'string' ? body.description : '',
      body.resource,
      body.action as 'read' | 'write' | 'delete' | 'manage',
      user.sub,
    );

    reply.status(201);
    return { data: result };
  });

  // ─── Platform Admin Endpoints ──────────────────────────────────────────

  fastify.get(`${prefix}/platform/stats`, async (request) => {
    const user = extractUser(request);
    await checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform');

    const stats = await adminService.getPlatformStats();
    return { data: stats };
  });

  fastify.get(`${prefix}/platform/users`, async (request) => {
    const user = extractUser(request);
    await checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform');

    const query = paginationSchema.parse(request.query);
    return adminService.listPlatformUsers(query.page, query.limit);
  });

  fastify.get(`${prefix}/platform/clients`, async (request) => {
    const user = extractUser(request);
    await checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform');

    const query = paginationSchema.parse(request.query);
    return adminService.listPlatformClients(query.page, query.limit);
  });

  fastify.get(`${prefix}/platform/clients/:id`, async (request) => {
    const user = extractUser(request);
    await checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform');

    const { id } = request.params as { id: string };
    const result = await adminService.getPlatformClient(id);
    return { data: result };
  });
};

/**
 * Extracts only the authenticated user from the request (no tenant required).
 * Used for "me" endpoints that do not require a tenant header.
 *
 * @param request - The Fastify request
 * @returns The authenticated user
 * @throws {AuthenticationError} If user is not authenticated
 */
function extractUser(request: FastifyRequest): {
  readonly sub: string;
  readonly scopes: ReadonlyArray<string>;
} {
  if (request.user === null) {
    throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
  }
  return request.user;
}

/**
 * Extracts authenticated user and tenant context from the request.
 *
 * @param request - The Fastify request
 * @returns User and tenant context
 * @throws {AuthenticationError} If user or tenant is missing
 */
function extractContext(request: FastifyRequest): {
  user: { readonly sub: string; readonly scopes: ReadonlyArray<string> };
  tenantId: string;
} {
  if (request.user === null) {
    throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
  }
  if (request.tenantId === null) {
    throw new AuthenticationError('Tenant context is required.', 'AUTH_TENANT_REQUIRED');
  }
  return { user: request.user, tenantId: request.tenantId };
}

/**
 * Checks a single permission against OpenFGA.
 *
 * @param authzClient - The authorization client
 * @param userId - The user ID
 * @param relation - The required relation
 * @param object - The object to check against
 * @throws {AuthorizationError} If the user lacks the permission
 */
async function checkPermission(
  authzClient: AuthzClient,
  userId: string,
  relation: string,
  object: string,
): Promise<void> {
  // SECURITY: Platform admins bypass tenant-scoped permission checks
  if (object.startsWith('tenant:')) {
    const isPlatformAdmin = await authzClient.check({
      user: `user:${userId}`,
      relation: 'admin',
      object: 'system:platform',
    });
    if (isPlatformAdmin) {
      return;
    }
  }

  const allowed = await authzClient.check({
    user: `user:${userId}`,
    relation,
    object,
  });

  if (!allowed) {
    throw new AuthorizationError(
      'You do not have permission to perform this action.',
      'AUTHZ_PERMISSION_DENIED',
      { relation, object },
    );
  }
}

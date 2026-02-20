import { and, eq } from 'drizzle-orm';

import { permissions } from '../schema/permissions.js';
import { rolePermissions } from '../schema/role-permissions.js';
import { roles } from '../schema/roles.js';
import { userRoles } from '../schema/user-roles.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Find a role by ID.
 * @param db - Drizzle database instance.
 * @param id - The role UUID.
 * @returns The role row or `undefined`.
 */
export async function findRoleById(db: NodePgDatabase, id: string) {
  const rows = await db.select().from(roles).where(eq(roles.id, id)).limit(1);
  return rows[0];
}

/**
 * Find all roles belonging to a tenant.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @returns An array of role rows.
 */
export async function findRolesByTenant(db: NodePgDatabase, tenantId: string) {
  return db.select().from(roles).where(eq(roles.tenantId, tenantId));
}

/**
 * Insert a new role.
 * @param db - Drizzle database instance.
 * @param data - Role data to insert.
 * @returns The inserted row.
 */
export async function insertRole(db: NodePgDatabase, data: typeof roles.$inferInsert) {
  const rows = await db.insert(roles).values(data).returning();
  return rows[0]!;
}

/**
 * Update a role by ID.
 * @param db - Drizzle database instance.
 * @param id - The role UUID.
 * @param data - Partial role data to update.
 * @returns The updated row or `undefined`.
 */
export async function updateRole(
  db: NodePgDatabase,
  id: string,
  data: Partial<typeof roles.$inferInsert>,
) {
  const rows = await db.update(roles).set(data).where(eq(roles.id, id)).returning();
  return rows[0];
}

/**
 * Delete a role by ID.
 * @param db - Drizzle database instance.
 * @param id - The role UUID.
 * @returns The deleted row or `undefined`.
 */
export async function deleteRole(db: NodePgDatabase, id: string) {
  const rows = await db.delete(roles).where(eq(roles.id, id)).returning();
  return rows[0];
}

/**
 * Assign a role to a user.
 * @param db - Drizzle database instance.
 * @param userId - The user UUID.
 * @param roleId - The role UUID.
 */
export async function assignRoleToUser(db: NodePgDatabase, userId: string, roleId: string) {
  await db.insert(userRoles).values({ userId, roleId }).onConflictDoNothing();
}

/**
 * Remove a role from a user.
 * @param db - Drizzle database instance.
 * @param userId - The user UUID.
 * @param roleId - The role UUID.
 */
export async function removeRoleFromUser(db: NodePgDatabase, userId: string, roleId: string) {
  await db.delete(userRoles).where(and(eq(userRoles.userId, userId), eq(userRoles.roleId, roleId)));
}

/**
 * Get all roles assigned to a user.
 * @param db - Drizzle database instance.
 * @param userId - The user UUID.
 * @returns An array of role rows.
 */
export async function findRolesByUser(db: NodePgDatabase, userId: string) {
  return db
    .select({ role: roles })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId));
}

/**
 * Assign a permission to a role.
 * @param db - Drizzle database instance.
 * @param roleId - The role UUID.
 * @param permissionId - The permission UUID.
 */
export async function assignPermissionToRole(
  db: NodePgDatabase,
  roleId: string,
  permissionId: string,
) {
  await db.insert(rolePermissions).values({ roleId, permissionId }).onConflictDoNothing();
}

/**
 * Remove a permission from a role.
 * @param db - Drizzle database instance.
 * @param roleId - The role UUID.
 * @param permissionId - The permission UUID.
 */
export async function removePermissionFromRole(
  db: NodePgDatabase,
  roleId: string,
  permissionId: string,
) {
  await db
    .delete(rolePermissions)
    .where(and(eq(rolePermissions.roleId, roleId), eq(rolePermissions.permissionId, permissionId)));
}

/**
 * Get all permissions assigned to a role.
 * @param db - Drizzle database instance.
 * @param roleId - The role UUID.
 * @returns An array of permission rows.
 */
export async function findPermissionsByRole(db: NodePgDatabase, roleId: string) {
  return db
    .select({ permission: permissions })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(rolePermissions.roleId, roleId));
}

/**
 * Insert a new permission.
 * @param db - Drizzle database instance.
 * @param data - Permission data to insert.
 * @returns The inserted row.
 */
export async function insertPermission(db: NodePgDatabase, data: typeof permissions.$inferInsert) {
  const rows = await db.insert(permissions).values(data).returning();
  return rows[0]!;
}

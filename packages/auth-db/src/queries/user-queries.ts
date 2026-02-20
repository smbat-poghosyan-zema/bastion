import { and, count, eq } from 'drizzle-orm';

import { users } from '../schema/users.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Find a user by ID.
 * @param db - Drizzle database instance.
 * @param id - The user UUID.
 * @returns The user row or `undefined`.
 */
export async function findUserById(db: NodePgDatabase, id: string) {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0];
}

/**
 * Find a user by email within a tenant.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @param email - The user's email address.
 * @returns The user row or `undefined`.
 */
export async function findUserByEmail(db: NodePgDatabase, tenantId: string, email: string) {
  const rows = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, tenantId), eq(users.email, email)))
    .limit(1);
  return rows[0];
}

/**
 * Insert a new user.
 * @param db - Drizzle database instance.
 * @param data - User data to insert.
 * @returns The inserted user row.
 */
export async function insertUser(db: NodePgDatabase, data: typeof users.$inferInsert) {
  const rows = await db.insert(users).values(data).returning();
  return rows[0]!;
}

/**
 * Update an existing user by ID.
 * @param db - Drizzle database instance.
 * @param id - The user UUID.
 * @param data - Partial user data to update.
 * @returns The updated user row or `undefined`.
 */
export async function updateUser(
  db: NodePgDatabase,
  id: string,
  data: Partial<typeof users.$inferInsert>,
) {
  const rows = await db.update(users).set(data).where(eq(users.id, id)).returning();
  return rows[0];
}

/**
 * Delete a user by ID.
 * @param db - Drizzle database instance.
 * @param id - The user UUID.
 * @returns The deleted user row or `undefined`.
 */
export async function deleteUser(db: NodePgDatabase, id: string) {
  const rows = await db.delete(users).where(eq(users.id, id)).returning();
  return rows[0];
}

/**
 * List users belonging to a tenant with pagination.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @param limit - Maximum number of rows to return.
 * @param offset - Number of rows to skip.
 * @returns An array of user rows.
 */
export async function listUsersByTenant(
  db: NodePgDatabase,
  tenantId: string,
  limit: number,
  offset: number,
) {
  return db.select().from(users).where(eq(users.tenantId, tenantId)).limit(limit).offset(offset);
}

/**
 * Count the number of users belonging to a tenant.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @returns The number of users in the tenant.
 */
export async function countUsersByTenant(db: NodePgDatabase, tenantId: string): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(users)
    .where(eq(users.tenantId, tenantId));
  return rows[0]?.value ?? 0;
}

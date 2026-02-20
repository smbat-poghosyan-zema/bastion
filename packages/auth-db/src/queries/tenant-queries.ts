import { eq } from 'drizzle-orm';

import { tenants } from '../schema/tenants.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Find a tenant by its unique ID.
 * @param db - Drizzle database instance.
 * @param id - The tenant UUID.
 * @returns The tenant row or `undefined`.
 */
export async function findTenantById(db: NodePgDatabase, id: string) {
  const rows = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
  return rows[0];
}

/**
 * Find a tenant by its slug.
 * @param db - Drizzle database instance.
 * @param slug - The tenant slug.
 * @returns The tenant row or `undefined`.
 */
export async function findTenantBySlug(db: NodePgDatabase, slug: string) {
  const rows = await db.select().from(tenants).where(eq(tenants.slug, slug)).limit(1);
  return rows[0];
}

/**
 * Insert a new tenant.
 * @param db - Drizzle database instance.
 * @param data - Tenant data to insert.
 * @returns The inserted tenant row.
 */
export async function insertTenant(db: NodePgDatabase, data: typeof tenants.$inferInsert) {
  const rows = await db.insert(tenants).values(data).returning();
  return rows[0]!;
}

/**
 * Update an existing tenant by ID.
 * @param db - Drizzle database instance.
 * @param id - The tenant UUID.
 * @param data - Partial tenant data to update.
 * @returns The updated tenant row or `undefined`.
 */
export async function updateTenant(
  db: NodePgDatabase,
  id: string,
  data: Partial<typeof tenants.$inferInsert>,
) {
  const rows = await db.update(tenants).set(data).where(eq(tenants.id, id)).returning();
  return rows[0];
}

/**
 * List tenants with pagination.
 * @param db - Drizzle database instance.
 * @param limit - Maximum number of rows to return.
 * @param offset - Number of rows to skip.
 * @returns An array of tenant rows.
 */
export async function listTenants(db: NodePgDatabase, limit: number, offset: number) {
  return db.select().from(tenants).limit(limit).offset(offset);
}

/**
 * Delete a tenant by ID.
 * @param db - Drizzle database instance.
 * @param id - The tenant UUID.
 * @returns The deleted tenant row or `undefined`.
 */
export async function deleteTenant(db: NodePgDatabase, id: string) {
  const rows = await db.delete(tenants).where(eq(tenants.id, id)).returning();
  return rows[0];
}

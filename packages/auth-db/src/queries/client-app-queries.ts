import { and, eq } from 'drizzle-orm';

import { clientApps } from '../schema/client-apps.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Find a client application by ID.
 * @param db - Drizzle database instance.
 * @param id - The client app UUID.
 * @returns The client app row or `undefined`.
 */
export async function findClientAppById(db: NodePgDatabase, id: string) {
  const rows = await db.select().from(clientApps).where(eq(clientApps.id, id)).limit(1);
  return rows[0];
}

/**
 * Find all client applications for a tenant.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @returns An array of client app rows.
 */
export async function findClientAppsByTenant(db: NodePgDatabase, tenantId: string) {
  return db.select().from(clientApps).where(eq(clientApps.tenantId, tenantId));
}

/**
 * Find a client application by ID within a tenant.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @param clientId - The client app UUID.
 * @returns The client app row or `undefined`.
 */
export async function findClientAppByTenantAndId(
  db: NodePgDatabase,
  tenantId: string,
  clientId: string,
) {
  const rows = await db
    .select()
    .from(clientApps)
    .where(and(eq(clientApps.tenantId, tenantId), eq(clientApps.id, clientId)))
    .limit(1);
  return rows[0];
}

/**
 * Insert a new client application.
 * @param db - Drizzle database instance.
 * @param data - Client app data to insert.
 * @returns The inserted row.
 */
export async function insertClientApp(db: NodePgDatabase, data: typeof clientApps.$inferInsert) {
  const rows = await db.insert(clientApps).values(data).returning();
  return rows[0]!;
}

/**
 * Update a client application by ID.
 * @param db - Drizzle database instance.
 * @param id - The client app UUID.
 * @param data - Partial data to update.
 * @returns The updated row or `undefined`.
 */
export async function updateClientApp(
  db: NodePgDatabase,
  id: string,
  data: Partial<typeof clientApps.$inferInsert>,
) {
  const rows = await db.update(clientApps).set(data).where(eq(clientApps.id, id)).returning();
  return rows[0];
}

/**
 * Delete a client application by ID.
 * @param db - Drizzle database instance.
 * @param id - The client app UUID.
 * @returns The deleted row or `undefined`.
 */
export async function deleteClientApp(db: NodePgDatabase, id: string) {
  const rows = await db.delete(clientApps).where(eq(clientApps.id, id)).returning();
  return rows[0];
}

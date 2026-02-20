import { and, eq } from 'drizzle-orm';

import { credentials } from '../schema/credentials.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Find a credential by ID.
 * @param db - Drizzle database instance.
 * @param id - The credential UUID.
 * @returns The credential row or `undefined`.
 */
export async function findCredentialById(db: NodePgDatabase, id: string) {
  const rows = await db.select().from(credentials).where(eq(credentials.id, id)).limit(1);
  return rows[0];
}

/**
 * Find all credentials of a specific type for a user.
 * @param db - Drizzle database instance.
 * @param userId - The user UUID.
 * @param type - The credential type to filter by.
 * @returns An array of credential rows.
 */
export async function findCredentialsByUserAndType(
  db: NodePgDatabase,
  userId: string,
  type: 'password' | 'webauthn' | 'totp' | 'backup_codes',
) {
  return db
    .select()
    .from(credentials)
    .where(and(eq(credentials.userId, userId), eq(credentials.type, type)));
}

/**
 * Insert a new credential.
 * @param db - Drizzle database instance.
 * @param data - Credential data to insert.
 * @returns The inserted row.
 */
export async function insertCredential(db: NodePgDatabase, data: typeof credentials.$inferInsert) {
  const rows = await db.insert(credentials).values(data).returning();
  return rows[0]!;
}

/**
 * Update a credential by ID (e.g. update last_used_at).
 * @param db - Drizzle database instance.
 * @param id - The credential UUID.
 * @param data - Partial data to update.
 * @returns The updated row or `undefined`.
 */
export async function updateCredential(
  db: NodePgDatabase,
  id: string,
  data: Partial<typeof credentials.$inferInsert>,
) {
  const rows = await db.update(credentials).set(data).where(eq(credentials.id, id)).returning();
  return rows[0];
}

/**
 * Delete a credential by ID.
 * @param db - Drizzle database instance.
 * @param id - The credential UUID.
 * @returns The deleted row or `undefined`.
 */
export async function deleteCredential(db: NodePgDatabase, id: string) {
  const rows = await db.delete(credentials).where(eq(credentials.id, id)).returning();
  return rows[0];
}

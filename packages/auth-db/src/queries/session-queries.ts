import { and, eq, gt } from 'drizzle-orm';

import { sessions } from '../schema/sessions.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Find a session by ID.
 * @param db - Drizzle database instance.
 * @param id - The session UUID.
 * @returns The session row or `undefined`.
 */
export async function findSessionById(db: NodePgDatabase, id: string) {
  const rows = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
  return rows[0];
}

/**
 * Find all active (non-expired) sessions for a user.
 * @param db - Drizzle database instance.
 * @param userId - The user UUID.
 * @returns An array of active session rows.
 */
export async function findActiveSessionsByUser(db: NodePgDatabase, userId: string) {
  return db
    .select()
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())));
}

/**
 * Insert a new session.
 * @param db - Drizzle database instance.
 * @param data - Session data to insert.
 * @returns The inserted session row.
 */
export async function insertSession(db: NodePgDatabase, data: typeof sessions.$inferInsert) {
  const rows = await db.insert(sessions).values(data).returning();
  return rows[0]!;
}

/**
 * Update a session (e.g. bump `last_active_at`).
 * @param db - Drizzle database instance.
 * @param id - The session UUID.
 * @param data - Partial session data to update.
 * @returns The updated session row or `undefined`.
 */
export async function updateSession(
  db: NodePgDatabase,
  id: string,
  data: Partial<typeof sessions.$inferInsert>,
) {
  const rows = await db.update(sessions).set(data).where(eq(sessions.id, id)).returning();
  return rows[0];
}

/**
 * Delete a session by ID (logout).
 * @param db - Drizzle database instance.
 * @param id - The session UUID.
 * @returns The deleted session row or `undefined`.
 */
export async function deleteSession(db: NodePgDatabase, id: string) {
  const rows = await db.delete(sessions).where(eq(sessions.id, id)).returning();
  return rows[0];
}

/**
 * Delete all sessions for a user (forced logout).
 * @param db - Drizzle database instance.
 * @param userId - The user UUID.
 * @returns The number of deleted rows.
 */
export async function deleteAllSessionsByUser(db: NodePgDatabase, userId: string) {
  const rows = await db.delete(sessions).where(eq(sessions.userId, userId)).returning();
  return rows.length;
}

import { and, desc, eq } from 'drizzle-orm';

import { auditLogs } from '../schema/audit-logs.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Insert a new audit log entry.
 * @param db - Drizzle database instance.
 * @param data - Audit log data to insert.
 * @returns The inserted row.
 */
export async function insertAuditLog(db: NodePgDatabase, data: typeof auditLogs.$inferInsert) {
  const rows = await db.insert(auditLogs).values(data).returning();
  return rows[0]!;
}

/**
 * List audit log entries for a tenant with pagination, newest first.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @param limit - Maximum rows to return.
 * @param offset - Rows to skip.
 * @returns An array of audit log rows.
 */
export async function listAuditLogsByTenant(
  db: NodePgDatabase,
  tenantId: string,
  limit: number,
  offset: number,
) {
  return db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.tenantId, tenantId))
    .orderBy(desc(auditLogs.timestamp))
    .limit(limit)
    .offset(offset);
}

/**
 * List audit log entries for a specific user within a tenant.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @param userId - The user UUID.
 * @param limit - Maximum rows to return.
 * @param offset - Rows to skip.
 * @returns An array of audit log rows.
 */
export async function listAuditLogsByUser(
  db: NodePgDatabase,
  tenantId: string,
  userId: string,
  limit: number,
  offset: number,
) {
  return db
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.tenantId, tenantId), eq(auditLogs.userId, userId)))
    .orderBy(desc(auditLogs.timestamp))
    .limit(limit)
    .offset(offset);
}

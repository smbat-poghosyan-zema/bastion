import { count, desc, eq, gt } from 'drizzle-orm';

import { clientApps } from '../schema/client-apps.js';
import { roles } from '../schema/roles.js';
import { sessions } from '../schema/sessions.js';
import { tenants } from '../schema/tenants.js';
import { users } from '../schema/users.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Count all users across all tenants.
 * @param db - Drizzle database instance.
 * @returns The total number of users.
 */
export async function countAllUsers(db: NodePgDatabase): Promise<number> {
  const rows = await db.select({ value: count() }).from(users);
  return rows[0]?.value ?? 0;
}

/**
 * Count all client applications across all tenants.
 * @param db - Drizzle database instance.
 * @returns The total number of client applications.
 */
export async function countAllClients(db: NodePgDatabase): Promise<number> {
  const rows = await db.select({ value: count() }).from(clientApps);
  return rows[0]?.value ?? 0;
}

/**
 * Count all roles across all tenants.
 * @param db - Drizzle database instance.
 * @returns The total number of roles.
 */
export async function countAllRoles(db: NodePgDatabase): Promise<number> {
  const rows = await db.select({ value: count() }).from(roles);
  return rows[0]?.value ?? 0;
}

/**
 * Count all active (non-expired) sessions across all tenants.
 * @param db - Drizzle database instance.
 * @returns The total number of active sessions.
 */
export async function countAllSessions(db: NodePgDatabase): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(sessions)
    .where(gt(sessions.expiresAt, new Date()));
  return rows[0]?.value ?? 0;
}

/**
 * Count all tenants.
 * @param db - Drizzle database instance.
 * @returns The total number of tenants.
 */
export async function countAllTenants(db: NodePgDatabase): Promise<number> {
  const rows = await db.select({ value: count() }).from(tenants);
  return rows[0]?.value ?? 0;
}

/**
 * List all users across all tenants with tenant metadata, paginated.
 * @param db - Drizzle database instance.
 * @param page - Page number (1-based).
 * @param limit - Maximum number of rows to return.
 * @returns An object containing user rows with tenant info and total count.
 */
export async function listAllUsers(
  db: NodePgDatabase,
  page: number,
  limit: number,
): Promise<{
  rows: {
    user: typeof users.$inferSelect;
    tenantName: string | null;
    tenantSlug: string | null;
  }[];
  total: number;
}> {
  const offset = (page - 1) * limit;

  const [dataRows, countRows] = await Promise.all([
    db
      .select({
        user: users,
        tenantName: tenants.name,
        tenantSlug: tenants.slug,
      })
      .from(users)
      .leftJoin(tenants, eq(users.tenantId, tenants.id))
      .orderBy(desc(users.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(users),
  ]);

  return {
    rows: dataRows,
    total: countRows[0]?.value ?? 0,
  };
}

/**
 * Find a single client application by ID with tenant metadata (no tenant scoping).
 * @param db - Drizzle database instance.
 * @param clientId - The client app UUID.
 * @returns The client app row with tenant info, or `undefined` if not found.
 */
export async function findClientWithTenant(
  db: NodePgDatabase,
  clientId: string,
): Promise<
  | {
      clientApp: typeof clientApps.$inferSelect;
      tenantName: string | null;
      tenantSlug: string | null;
    }
  | undefined
> {
  const rows = await db
    .select({
      clientApp: clientApps,
      tenantName: tenants.name,
      tenantSlug: tenants.slug,
    })
    .from(clientApps)
    .leftJoin(tenants, eq(clientApps.tenantId, tenants.id))
    .where(eq(clientApps.id, clientId))
    .limit(1);
  return rows[0];
}

/**
 * List all client applications across all tenants with tenant metadata, paginated.
 * @param db - Drizzle database instance.
 * @param page - Page number (1-based).
 * @param limit - Maximum number of rows to return.
 * @returns An object containing client app rows with tenant info and total count.
 */
export async function listAllClients(
  db: NodePgDatabase,
  page: number,
  limit: number,
): Promise<{
  rows: {
    clientApp: typeof clientApps.$inferSelect;
    tenantName: string | null;
    tenantSlug: string | null;
  }[];
  total: number;
}> {
  const offset = (page - 1) * limit;

  const [dataRows, countRows] = await Promise.all([
    db
      .select({
        clientApp: clientApps,
        tenantName: tenants.name,
        tenantSlug: tenants.slug,
      })
      .from(clientApps)
      .leftJoin(tenants, eq(clientApps.tenantId, tenants.id))
      .orderBy(desc(clientApps.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(clientApps),
  ]);

  return {
    rows: dataRows,
    total: countRows[0]?.value ?? 0,
  };
}

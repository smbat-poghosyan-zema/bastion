import { drizzle } from 'drizzle-orm/node-postgres';

import { setTenantContext } from './connection.js';
import * as schema from './schema/index.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';

/** Drizzle database instance with Bastion schema. */
export type BastionDb = NodePgDatabase<typeof schema>;

/**
 * Execute a callback within a tenant-scoped database transaction.
 *
 * Acquires a client from the pool, sets `app.tenant_id` via `set_config`,
 * wraps the callback in a transaction, and releases the client afterward.
 *
 * @param pool - The pg Pool to acquire a client from.
 * @param tenantId - The UUID of the tenant to scope the transaction to.
 * @param fn - An async function receiving a Drizzle instance scoped to the client.
 * @returns The value returned by `fn`.
 * @throws Re-throws any error from `fn` after rolling back the transaction.
 */
export async function withTenantContext<T>(
  pool: pg.Pool,
  tenantId: string,
  fn: (db: BastionDb) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setTenantContext(client, tenantId);
    // SAFETY: drizzle(PoolClient, {schema}) returns the same query interface as
    // drizzle(Pool, {schema}). The only difference is the $client property type,
    // which is not used by callers. This cast is necessary because Drizzle's
    // overloads produce nominally different types for Pool vs PoolClient.
    const scopedDb: BastionDb = drizzle(client, { schema }) as BastionDb;
    const result = await fn(scopedDb);
    await client.query('COMMIT');
    return result;
  } catch (error: unknown) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

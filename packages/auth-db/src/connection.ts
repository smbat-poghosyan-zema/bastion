import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import * as schema from './schema/index.js';

/** Configuration required to create a database connection. */
export interface DatabaseConfig {
  /** PostgreSQL connection string (e.g. `postgresql://user:pass@host:5432/db`). */
  connectionString: string;
  /** Minimum number of clients in the pool. */
  poolMin?: number;
  /** Maximum number of clients in the pool. */
  poolMax?: number;
}

/** Wrapper around Drizzle + pg Pool exposing lifecycle helpers. */
export interface Database {
  /** The Drizzle ORM instance with typed schema. */
  db: ReturnType<typeof drizzle<typeof schema>>;
  /** The underlying pg Pool for low-level operations. */
  pool: pg.Pool;
  /** Run `SELECT 1` to verify the connection is alive. */
  healthCheck: () => Promise<void>;
  /** Gracefully shut down the pool. */
  disconnect: () => Promise<void>;
}

/**
 * Create a Drizzle database instance backed by a pg Pool.
 * @param config - Connection parameters.
 * @returns A `Database` object with `db`, `pool`, `healthCheck`, and `disconnect`.
 */
export function createDatabase(config: DatabaseConfig): Database {
  const pool = new pg.Pool({
    connectionString: config.connectionString,
    min: config.poolMin ?? 2,
    max: config.poolMax ?? 10,
  });

  const db = drizzle(pool, { schema });

  return {
    db,
    pool,
    async healthCheck() {
      const client = await pool.connect();
      try {
        await client.query('SELECT 1');
      } finally {
        client.release();
      }
    },
    async disconnect() {
      await pool.end();
    },
  };
}

/**
 * Set the tenant context for RLS on a specific client connection.
 * Uses parameterized query to prevent SQL injection.
 * @param client - A pg PoolClient obtained from `pool.connect()`.
 * @param tenantId - The UUID of the tenant to scope queries to.
 */
export async function setTenantContext(client: pg.PoolClient, tenantId: string): Promise<void> {
  // SECURITY: parameterized via $1 — never interpolate tenantId into the string.
  await client.query('SELECT set_config($1, $2, true)', ['app.tenant_id', tenantId]);
}

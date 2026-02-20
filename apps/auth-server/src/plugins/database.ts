import { createDatabase, withTenantContext } from '@bastion/auth-db';

import type { Database, DatabaseConfig } from '@bastion/auth-db';
import type { FastifyPluginAsync } from 'fastify';

/** Options controlling how the database plugin initializes. */
export interface DatabasePluginOptions {
  readonly enabled?: boolean;
  readonly databaseFactory?: (config: DatabaseConfig) => Database;
}

/**
 * Registers the database connection and tenant-scoped helper on Fastify.
 *
 * @param fastify - Fastify application instance.
 * @param options - Plugin options.
 */
export const databasePlugin: FastifyPluginAsync<DatabasePluginOptions> = async (
  fastify,
  options,
) => {
  if (!fastify.hasDecorator('database')) {
    fastify.decorate('database', null);
  }

  if (!fastify.hasDecorator('withTenantContext')) {
    fastify.decorate('withTenantContext', null);
  }

  if (options.enabled === false) {
    return;
  }

  const databaseFactory = options.databaseFactory ?? createDatabase;
  const database = databaseFactory({
    connectionString: fastify.config.database.url,
    poolMin: fastify.config.database.poolMin,
    poolMax: fastify.config.database.poolMax,
  });

  fastify.database = database;
  /* c8 ignore next 2 */
  fastify.withTenantContext = (tenantId, handler) =>
    withTenantContext(database.pool, tenantId, handler);

  fastify.addReadinessCheck({
    name: 'database',
    critical: true,
    check: async () => {
      await database.healthCheck();
    },
  });

  fastify.addHook('onClose', async () => {
    await database.disconnect();
  });
};

Object.defineProperty(databasePlugin, Symbol.for('skip-override'), {
  value: true,
});

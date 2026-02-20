import Fastify from 'fastify';

import { createTestConfig } from './config.js';

import type { AppConfig } from '../../src/config/index.js';
import type { ReadinessCheck } from '../../src/plugins/readiness.js';
import type { FastifyInstance } from 'fastify';

/**
 * Creates a Fastify test instance with core decorators expected by plugins.
 *
 * @param config - Optional config override.
 * @returns Fastify instance.
 */
export function createPluginTestApp(config: AppConfig = createTestConfig()): FastifyInstance {
  const app = Fastify({ logger: false });
  const readinessChecks: ReadinessCheck[] = [];

  app.decorate('config', config);
  app.decorate('readinessChecks', readinessChecks);
  app.decorate('addReadinessCheck', (check: ReadinessCheck) => {
    readinessChecks.push(check);
  });
  app.decorate('database', null);
  app.decorate('withTenantContext', null);
  app.decorate('valkey', null);
  app.decorate('sessionStore', null);
  app.decorate('tokenService', null);

  return app;
}

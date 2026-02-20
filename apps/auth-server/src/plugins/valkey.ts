import { Redis } from 'ioredis';

import type { FastifyPluginAsync } from 'fastify';

/** Minimal Valkey client methods used by the auth-server shell. */
export interface ValkeyClient {
  ping: () => Promise<string>;
  quit: () => Promise<string>;
  get: (key: string) => Promise<string | null>;
  set: (...args: ReadonlyArray<string | number>) => Promise<'OK' | null>;
}

/** Options controlling valkey client initialization. */
export interface ValkeyPluginOptions {
  readonly enabled?: boolean;
  readonly createClient?: (url: string, keyPrefix: string) => Redis;
}

/**
 * Registers Valkey on Fastify and wires readiness + shutdown handling.
 *
 * @param fastify - Fastify application instance.
 * @param options - Plugin options.
 */
export const valkeyPlugin: FastifyPluginAsync<ValkeyPluginOptions> = async (fastify, options) => {
  if (!fastify.hasDecorator('valkey')) {
    fastify.decorate('valkey', null);
  }

  if (options.enabled === false) {
    return;
  }

  const createClient = options.createClient ?? createDefaultClient;
  const client = createClient(fastify.config.valkey.url, fastify.config.valkey.keyPrefix);

  // WHY: lazyConnect + enableOfflineQueue:false means we must connect eagerly
  await client.connect();

  fastify.valkey = client;
  fastify.addReadinessCheck({
    name: 'valkey',
    critical: true,
    check: async () => {
      await client.ping();
    },
  });

  fastify.addHook('onClose', async () => {
    try {
      await client.quit();
    } catch {
      client.disconnect();
    }
  });
};

/* c8 ignore start */
function createDefaultClient(url: string, keyPrefix: string): Redis {
  return new Redis(url, {
    keyPrefix,
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
}
/* c8 ignore stop */

Object.defineProperty(valkeyPlugin, Symbol.for('skip-override'), {
  value: true,
});

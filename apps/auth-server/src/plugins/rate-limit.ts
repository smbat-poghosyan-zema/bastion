import fastifyRateLimit from '@fastify/rate-limit';

import type { FastifyPluginAsync } from 'fastify';

/** Optional overrides for global rate-limit configuration. */
export interface RateLimitPluginOptions {
  readonly max?: number;
  readonly timeWindow?: string;
}

/**
 * Registers global API rate limiting defaults.
 *
 * @param fastify - Fastify application instance.
 * @param options - Plugin options.
 */
export const rateLimitPlugin: FastifyPluginAsync<RateLimitPluginOptions> = async (
  fastify,
  options,
) => {
  await fastify.register(fastifyRateLimit, {
    global: true,
    max: options.max ?? fastify.config.rateLimit.globalMax,
    timeWindow: options.timeWindow ?? fastify.config.rateLimit.globalWindow,
    skipOnError: true,
    keyGenerator: (request) => request.ip,
  });
};

Object.defineProperty(rateLimitPlugin, Symbol.for('skip-override'), {
  value: true,
});

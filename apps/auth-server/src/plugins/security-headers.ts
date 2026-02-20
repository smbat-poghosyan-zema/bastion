import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyHelmet from '@fastify/helmet';

import type { FastifyPluginAsync } from 'fastify';

/**
 * Registers security-related HTTP plugins (helmet, CORS, cookie parsing).
 *
 * @param fastify - Fastify application instance.
 */
export const securityHeadersPlugin: FastifyPluginAsync = async (fastify) => {
  await fastify.register(fastifyHelmet, {
    global: true,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  });

  const allowedOrigins = new Set(fastify.config.server.corsOrigins);

  await fastify.register(fastifyCors, {
    credentials: true,
    origin: (origin, callback) => {
      if (origin === undefined || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error('CORS origin denied.'), false);
    },
    allowedHeaders: ['authorization', 'content-type', 'dpop', 'x-tenant-id', 'x-request-id'],
  });

  await fastify.register(fastifyCookie, {
    hook: 'onRequest',
    parseOptions: {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    },
  });
};

Object.defineProperty(securityHeadersPlugin, Symbol.for('skip-override'), {
  value: true,
});

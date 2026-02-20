import type { FastifyPluginAsync } from 'fastify';

/**
 * Registers response hooks that strip potentially dangerous headers
 * and ensure secure defaults on all outgoing responses.
 *
 * @param fastify - Fastify application instance.
 */
export const responseSanitizationPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('onSend', (_request, reply, payload, done) => {
    // SECURITY: Remove server identification headers
    reply.removeHeader('x-powered-by');
    reply.removeHeader('server');

    // SECURITY: Ensure JSON content type to prevent browser MIME-sniffing attacks
    const contentType = reply.getHeader('content-type');
    if (contentType === undefined) {
      reply.header('content-type', 'application/json; charset=utf-8');
    }

    // SECURITY: Prevent caching of auth responses
    reply.header('cache-control', 'no-store, no-cache, must-revalidate, private');
    reply.header('pragma', 'no-cache');

    done(null, payload);
  });
};

Object.defineProperty(responseSanitizationPlugin, Symbol.for('skip-override'), {
  value: true,
});

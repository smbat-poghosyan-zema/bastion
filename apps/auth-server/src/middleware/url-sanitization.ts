import type { FastifyPluginAsync } from 'fastify';

/** Characters that should never appear in URL paths for an auth API. */
const DISALLOWED_PATTERNS = [
  /\.\./, // Path traversal
  /%2e%2e/i, // URL-encoded path traversal
  /%00/, // Null byte injection
  /\0/, // Literal null byte
];

/**
 * Registers URL sanitization to reject requests with suspicious path patterns.
 *
 * @param fastify - Fastify application instance.
 */
export const urlSanitizationPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('onRequest', (request, reply, done) => {
    const url = request.url;

    for (const pattern of DISALLOWED_PATTERNS) {
      if (pattern.test(url)) {
        reply.status(400).send({
          error: {
            code: 'INVALID_URL',
            message: 'The request URL contains disallowed characters.',
          },
        });
        return;
      }
    }

    done();
  });
};

Object.defineProperty(urlSanitizationPlugin, Symbol.for('skip-override'), {
  value: true,
});

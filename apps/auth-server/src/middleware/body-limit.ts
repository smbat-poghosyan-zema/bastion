import type { FastifyPluginAsync } from 'fastify';

/** Maximum request body size in bytes (1 MB). */
const DEFAULT_BODY_LIMIT = 1_048_576;

/** Options for the body limit plugin. */
export interface BodyLimitPluginOptions {
  readonly limit?: number;
}

/**
 * Registers a global body size limit on the Fastify instance.
 * Rejects requests whose Content-Length exceeds the configured limit.
 *
 * @param fastify - Fastify application instance.
 * @param options - Plugin options.
 */
export const bodyLimitPlugin: FastifyPluginAsync<BodyLimitPluginOptions> = async (
  fastify,
  options,
) => {
  const limit = options.limit ?? DEFAULT_BODY_LIMIT;

  fastify.addHook('onRequest', (request, reply, done) => {
    const contentLength = request.headers['content-length'];
    if (contentLength !== undefined) {
      const size = parseInt(contentLength, 10);
      if (!Number.isNaN(size) && size > limit) {
        reply.status(413).send({
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'Request body exceeds the maximum allowed size.',
          },
        });
        return;
      }
    }
    done();
  });
};

Object.defineProperty(bodyLimitPlugin, Symbol.for('skip-override'), {
  value: true,
});

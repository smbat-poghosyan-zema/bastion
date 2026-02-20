import type { FastifyPluginAsync } from 'fastify';

/**
 * Registers well-known endpoints (RFC 7517 JWKS).
 *
 * @param fastify - Fastify application instance.
 */
export const wellKnownRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/.well-known/jwks.json', async (_request, reply) => {
    const { tokenService } = fastify;

    if (tokenService === null) {
      reply.code(503);
      return { error: 'Token service is not available' };
    }

    const result = await tokenService.getJWKS();

    if (result._tag === 'Err') {
      reply.code(500);
      return { error: 'Failed to build JWKS' };
    }

    reply.header('Cache-Control', 'public, max-age=3600');
    return result.value;
  });
};

import { createRemoteJWKSet, jwtVerify } from 'jose';

import { BastionApiError } from '../errors.js';

import type { FastifyAuthPluginOptions } from '../types.js';
import type { JWTVerifyGetKey, JWTVerifyResult } from 'jose';

/** Minimal Fastify reply interface for the auth plugin. */
interface FastifyReply {
  code: (status: number) => FastifyReply;
  send: (body: unknown) => FastifyReply;
}

/** Minimal Fastify instance interface for the auth plugin. */
interface FastifyInstance {
  decorateRequest: (name: string, value: unknown) => void;
  addHook: (
    hook: string,
    handler: (
      request: {
        headers: Record<string, string | undefined>;
        bastionUser?: JWTVerifyResult['payload'];
      },
      reply: FastifyReply,
    ) => Promise<void | FastifyReply>,
  ) => void;
}

/** Fastify auth plugin function with display name symbol. */
export interface BastionFastifyPlugin {
  (fastify: FastifyInstance): Promise<void>;
  [key: symbol]: string;
}

/**
 * Creates a Fastify plugin that verifies Bearer tokens on incoming requests.
 * Attaches the verified token payload to `request.bastionUser` when authentication succeeds.
 *
 * @param options - Plugin configuration with JWKS URL, issuer, and audience
 * @returns A Fastify plugin function
 *
 * @example
 * ```typescript
 * import Fastify from 'fastify';
 * import { bastionAuthPlugin } from '@bastion/auth-sdk/fastify';
 *
 * const app = Fastify();
 * await app.register(bastionAuthPlugin({
 *   jwksUrl: 'https://auth.example.com/.well-known/jwks.json',
 *   issuer: 'https://auth.example.com',
 *   audience: 'bastion-api',
 * }));
 * ```
 */
export function bastionAuthPlugin(options: FastifyAuthPluginOptions): BastionFastifyPlugin {
  const { jwksUrl, issuer, audience } = options;
  const getKey: JWTVerifyGetKey = options.getKey ?? createRemoteJWKSet(new URL(jwksUrl));

  /**
   * Fastify plugin that adds Bearer token verification to all requests.
   *
   * @param fastify - Fastify instance
   * @returns Promise that resolves when the plugin is registered
   */
  async function plugin(fastify: FastifyInstance): Promise<void> {
    fastify.decorateRequest('bastionUser', undefined);

    // WHY: Fastify async hooks require `return reply` after `reply.send()` to short-circuit the request lifecycle.
    // A bare `return` does not prevent the route handler from executing.
    fastify.addHook('onRequest', async (request, reply) => {
      const authHeader = request.headers['authorization'];
      if (authHeader === undefined || !authHeader.startsWith('Bearer ')) {
        reply.code(401).send({
          error: {
            code: 'AUTH_MISSING_TOKEN',
            message: 'Missing or invalid Authorization header',
            statusCode: 401,
          },
        });
        return reply;
      }

      const token = authHeader.slice(7);

      try {
        const result = await jwtVerify(token, getKey, { issuer, audience });
        request.bastionUser = result.payload;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Token verification failed';
        const apiError = new BastionApiError(message, 'AUTH_INVALID_TOKEN', 401);
        reply.code(401).send({
          error: {
            code: apiError.code,
            message: apiError.message,
            statusCode: apiError.statusCode,
          },
        });
        return reply;
      }
    });
  }

  // WHY: Fastify uses Symbol.for('fastify.display-name') for plugin identification in error messages
  const pluginWithSymbol = plugin as BastionFastifyPlugin;
  pluginWithSymbol[Symbol.for('fastify.display-name')] = 'bastion-auth';

  // WHY: Without skip-override, Fastify encapsulates the plugin — its onRequest hook and
  // decorateRequest only apply within the plugin scope, not to sibling routes.
  // Auth must apply globally so all routes registered at the same level get protection.
  Object.defineProperty(pluginWithSymbol, Symbol.for('skip-override'), { value: true });

  return pluginWithSymbol;
}

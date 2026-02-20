import { AuthenticationError, AuthorizationError } from '@bastion/auth-types';

import type { AuthenticatedUser } from './auth-model.js';
import type { FastifyPluginAsync, FastifyRequest, preHandlerHookHandler } from 'fastify';

/** Verifies a bearer token and returns authenticated principal claims. */
export interface TokenVerifier {
  verify: (token: string) => Promise<AuthenticatedUser>;
}

/** Options controlling auth extraction and verification behavior. */
export interface AuthPluginOptions {
  readonly tokenVerifier?: TokenVerifier;
  readonly allowSessionFallback?: boolean;
}

/**
 * Registers auth context extraction (bearer token and optional session fallback).
 *
 * @param fastify - Fastify application instance.
 * @param options - Plugin options.
 */
export const authPlugin: FastifyPluginAsync<AuthPluginOptions> = async (fastify, options) => {
  if (!fastify.hasRequestDecorator('user')) {
    fastify.decorateRequest('user', null);
  }

  const tokenVerifier = options.tokenVerifier ?? createDefaultTokenVerifier();
  const allowSessionFallback = options.allowSessionFallback ?? true;

  fastify.addHook('preHandler', async (request) => {
    request.user = null;

    const bearerToken = readBearerToken(request.headers.authorization);
    if (bearerToken !== null) {
      request.user = await tokenVerifier.verify(bearerToken);
      return;
    }

    if (!allowSessionFallback || request.sessionId === null || fastify.sessionStore === null) {
      return;
    }

    const sessionResult = await fastify.sessionStore.get(request.sessionId);
    if (sessionResult._tag === 'Ok') {
      request.user = {
        sub: sessionResult.value.userId,
        scopes: [],
        tenantId: sessionResult.value.tenantId,
      };
    }
  });

  fastify.addReadinessCheck({
    name: 'openfga',
    critical: false,
    check: async () => {
      const healthUrl = `${fastify.config.openfga.apiUrl.replace(/\/$/, '')}/healthz`;
      const response = await fetch(healthUrl, { method: 'GET' });
      if (!response.ok) {
        throw new Error(`OpenFGA readiness failed with status ${response.status}.`);
      }
    },
  });
};

/**
 * Ensures a request has an authenticated principal.
 *
 * @param request - Fastify request.
 * @throws {AuthenticationError} When no authenticated principal is present.
 */
export async function requireAuth(request: FastifyRequest): Promise<void> {
  if (request.user === null) {
    throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
  }
}

/**
 * Ensures a request includes all required scopes.
 *
 * @param requiredScopes - Scopes required to access an endpoint.
 * @returns A Fastify preHandler hook.
 */
export function requireScopes(requiredScopes: ReadonlyArray<string>): preHandlerHookHandler {
  return async (request) => {
    await requireAuth(request);
    const user = request.user;

    if (user === null) {
      throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
    }

    const scopeSet = new Set(user.scopes);
    const missingScope = requiredScopes.find((scope) => !scopeSet.has(scope));

    if (missingScope !== undefined) {
      throw new AuthorizationError(
        `Missing required scope: ${missingScope}.`,
        'AUTH_SCOPE_MISSING',
      );
    }
  };
}

function createDefaultTokenVerifier(): TokenVerifier {
  return {
    async verify(_token: string): Promise<AuthenticatedUser> {
      throw new AuthenticationError(
        'Bearer token verification is not configured.',
        'AUTH_NOT_CONFIGURED',
      );
    },
  };
}

function readBearerToken(header: string | undefined): string | null {
  if (header === undefined || header.length === 0) {
    return null;
  }

  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || token === undefined || token.length === 0) {
    throw new AuthenticationError('Authorization header is malformed.', 'AUTH_HEADER_INVALID');
  }

  return token;
}

Object.defineProperty(authPlugin, Symbol.for('skip-override'), {
  value: true,
});

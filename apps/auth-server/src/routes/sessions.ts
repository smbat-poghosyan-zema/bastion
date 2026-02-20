import { AuthenticationError, NotFoundError, API_VERSION } from '@bastion/auth-types';

import { requireAuth } from '../plugins/auth.js';

import type { SessionStore } from '@bastion/auth-core';
import type { FastifyPluginAsync } from 'fastify';

/** Options for registering session routes. */
export interface SessionRoutesOptions {
  readonly sessionStore: SessionStore;
}

/**
 * Registers session management routes under /api/v1/sessions.
 *
 * @param fastify - Fastify application instance
 * @param options - Route options containing injected session store
 */
export const sessionRoutes: FastifyPluginAsync<SessionRoutesOptions> = async (fastify, options) => {
  const { sessionStore } = options;
  const prefix = `/api/${API_VERSION}/sessions`;

  fastify.addHook('preHandler', requireAuth);

  fastify.get(prefix, async (request) => {
    const user = requireUser(request.user);
    const tenantId = requireTenantId(request.tenantId);

    const result = await sessionStore.listForUser(user.sub, tenantId);
    if (result._tag === 'Err') {
      throw result.error;
    }

    return { sessions: result.value.map(sanitizeSession) };
  });

  fastify.get(`${prefix}/:sessionId`, async (request) => {
    requireUser(request.user);

    const params = request.params as { sessionId?: string };
    if (typeof params.sessionId !== 'string') {
      throw new NotFoundError('Session not found.', 'SESSION_NOT_FOUND');
    }

    const result = await sessionStore.get(params.sessionId);
    if (result._tag === 'Err') {
      throw result.error;
    }

    return { session: sanitizeSession(result.value) };
  });

  fastify.delete(`${prefix}/:sessionId`, async (request, reply) => {
    requireUser(request.user);

    const params = request.params as { sessionId?: string };
    if (typeof params.sessionId !== 'string') {
      throw new NotFoundError('Session not found.', 'SESSION_NOT_FOUND');
    }

    const result = await sessionStore.destroy(params.sessionId);
    if (result._tag === 'Err') {
      throw result.error;
    }

    reply.status(200);
    return { success: true };
  });

  fastify.delete(prefix, async (request, reply) => {
    const user = requireUser(request.user);
    const tenantId = requireTenantId(request.tenantId);

    const result = await sessionStore.destroyAllForUser(user.sub, tenantId);
    if (result._tag === 'Err') {
      throw result.error;
    }

    reply.status(200);
    return { destroyed: result.value };
  });
};

/**
 * Extracts required user from request, throwing if absent.
 *
 * @param user - Possibly null user from request
 * @returns The authenticated user
 * @throws {AuthenticationError} If no user is present
 */
function requireUser(
  user: {
    readonly sub: string;
    readonly scopes: ReadonlyArray<string>;
    readonly tenantId?: string;
  } | null,
): {
  readonly sub: string;
  readonly scopes: ReadonlyArray<string>;
  readonly tenantId?: string;
} {
  if (user === null) {
    throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
  }
  return user;
}

/**
 * Extracts a required tenant ID from the request, throwing if not present.
 *
 * @param tenantId - Possibly null tenant ID from request
 * @returns The tenant ID
 * @throws {AuthenticationError} If tenant ID is not set
 */
function requireTenantId(tenantId: string | null): string {
  if (tenantId === null) {
    throw new AuthenticationError('Tenant context is required.', 'AUTH_TENANT_REQUIRED');
  }
  return tenantId;
}

/**
 * Removes sensitive fields from a session before returning it.
 *
 * @param session - Raw session object
 * @returns Sanitized session for API response
 */
function sanitizeSession(session: {
  id: string;
  userId: string;
  tenantId: string;
  ipAddress: string;
  userAgent: string;
  expiresAt: Date;
  createdAt: Date;
  lastActiveAt: Date;
}): Record<string, unknown> {
  return {
    id: session.id,
    userId: session.userId,
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
    expiresAt: session.expiresAt.toISOString(),
    createdAt: session.createdAt.toISOString(),
    lastActiveAt: session.lastActiveAt.toISOString(),
  };
}

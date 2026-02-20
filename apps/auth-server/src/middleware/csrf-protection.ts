import { CSRF_HEADER_NAME } from '@bastion/auth-types';

import type { FastifyPluginAsync, FastifyRequest } from 'fastify';

/**
 * State-changing HTTP methods that require CSRF protection
 * when the request relies on cookie-based session authentication.
 */
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Options for the CSRF protection plugin. */
export interface CsrfProtectionPluginOptions {
  readonly headerName?: string;
  readonly enabled?: boolean;
}

/**
 * Registers CSRF protection for cookie-authenticated state-changing requests.
 *
 * Protection strategy: Double-submit via custom header. Browsers enforce that
 * cross-origin requests cannot set custom headers without a CORS preflight,
 * so requiring a non-empty `x-bastion-csrf` header on POST/PUT/PATCH/DELETE
 * from cookie-authenticated sessions is sufficient CSRF protection.
 *
 * @param fastify - Fastify application instance.
 * @param options - Plugin options.
 */
export const csrfProtectionPlugin: FastifyPluginAsync<CsrfProtectionPluginOptions> = async (
  fastify,
  options,
) => {
  const headerName = options.headerName ?? CSRF_HEADER_NAME;
  const enabled = options.enabled ?? true;

  if (!enabled) {
    return;
  }

  fastify.addHook('preHandler', async (request, reply) => {
    if (!requiresCsrfCheck(request)) {
      return;
    }

    const csrfHeader = request.headers[headerName];
    if (csrfHeader === undefined || csrfHeader === '') {
      return reply.status(403).send({
        error: {
          code: 'CSRF_TOKEN_MISSING',
          message: 'CSRF protection header is required for cookie-authenticated requests.',
        },
      });
    }
  });
};

/**
 * Determines whether a request requires CSRF validation.
 * Only state-changing methods with cookie-based auth need CSRF protection.
 * Requests with a Bearer token in the Authorization header are exempt
 * because they are not vulnerable to CSRF attacks.
 *
 * @param request - The Fastify request.
 * @returns Whether CSRF check is needed.
 */
function requiresCsrfCheck(request: FastifyRequest): boolean {
  if (!STATE_CHANGING_METHODS.has(request.method)) {
    return false;
  }

  // SECURITY: Bearer-token-authenticated requests are not CSRF-vulnerable
  const authHeader = request.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return false;
  }

  // SECURITY: Only require CSRF when the request carries a session ID, meaning
  // the server will authenticate it via cookie. Other cookies (e.g. refreshToken
  // stored client-side) do not grant session-based auth and are not CSRF vectors.
  // WHY: `sessionId` is decorated by the session plugin; guard against it being absent
  // (e.g. in standalone plugin tests that don't register the session plugin).
  const sessionId = 'sessionId' in request ? request.sessionId : null;
  if (sessionId === null || sessionId === undefined) {
    return false;
  }

  return true;
}

Object.defineProperty(csrfProtectionPlugin, Symbol.for('skip-override'), {
  value: true,
});

import {
  socialAuthorizeRequestSchema,
  socialCallbackQuerySchema,
  socialExchangeTicketRequestSchema,
  AuthenticationError,
  API_VERSION,
} from '@bastion/auth-types';

import { requireAuth } from '../plugins/auth.js';

import type { SocialAuthService } from '../services/social-auth-service.js';
import type { FastifyPluginAsync } from 'fastify';

/** Options for registering social auth routes. */
export interface SocialAuthRoutesOptions {
  readonly socialAuthService: SocialAuthService;
}

/**
 * Registers all social authentication routes under /api/v1/auth/social.
 *
 * @param fastify - Fastify application instance.
 * @param options - Route options containing injected social auth service.
 */
export const socialAuthRoutes: FastifyPluginAsync<SocialAuthRoutesOptions> = async (
  fastify,
  options,
) => {
  const { socialAuthService } = options;
  const prefix = `/api/${API_VERSION}/auth/social`;

  /**
   * POST /api/v1/auth/social/authorize
   * Public. Requires x-tenant-id. Returns { redirectUrl }.
   */
  fastify.post(`${prefix}/authorize`, async (request, reply) => {
    const body = socialAuthorizeRequestSchema.parse(request.body);
    const tenantId = requireTenantId(request.tenantId);
    const ipAddress = request.ip;
    const userAgent = request.headers['user-agent'] ?? 'unknown';

    const redirectUrl = await socialAuthService.initiateAuthorize(
      body,
      tenantId,
      ipAddress,
      userAgent,
    );

    reply.status(200);
    return { redirectUrl };
  });

  /**
   * GET /api/v1/auth/social/callback
   * Public. Browser redirect from OAuth provider. Redirects to UI with ticket.
   */
  fastify.get(`${prefix}/callback`, async (request, reply) => {
    const query = socialCallbackQuerySchema.parse(request.query);

    // WHY: Reconstruct the full callback URL for OIDC code exchange.
    // Arctic needs the complete URL to validate the state and exchange the code.
    const protocol = request.protocol;
    const host = request.hostname;
    const url = request.url;
    const callbackUrl = `${protocol}://${host}${url}`;

    const redirectUrl = await socialAuthService.handleCallback(
      query.code,
      query.state,
      callbackUrl,
    );

    return reply.redirect(redirectUrl);
  });

  /**
   * POST /api/v1/auth/social/exchange-ticket
   * Public. Exchanges a one-time ticket for tokens.
   */
  fastify.post(`${prefix}/exchange-ticket`, async (request, reply) => {
    const body = socialExchangeTicketRequestSchema.parse(request.body);

    const result = await socialAuthService.exchangeTicket(body.ticket);

    reply.status(200);
    return result;
  });

  /**
   * GET /api/v1/auth/social/accounts
   * Authenticated. Lists linked social accounts for the current user.
   */
  fastify.get(
    `${prefix}/accounts`,
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const user = request.user;
      if (user === null) {
        throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
      }

      const accounts = await socialAuthService.listLinkedAccounts(user.sub);

      reply.status(200);
      return { accounts };
    },
  );

  /**
   * DELETE /api/v1/auth/social/accounts/:id
   * Authenticated. Unlinks a social account.
   */
  fastify.delete(
    `${prefix}/accounts/:id`,
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const user = request.user;
      if (user === null) {
        throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
      }

      const { id } = request.params as { id: string };

      await socialAuthService.unlinkAccount(user.sub, id);

      reply.status(200);
      return { success: true };
    },
  );
};

/**
 * Extracts a required tenant ID from the request, throwing if not present.
 *
 * @param tenantId - Possibly null tenant ID from request.
 * @returns The tenant ID.
 * @throws {AuthenticationError} If tenant ID is not set.
 */
function requireTenantId(tenantId: string | null): string {
  if (tenantId === null) {
    throw new AuthenticationError('Tenant context is required.', 'AUTH_TENANT_REQUIRED');
  }
  return tenantId;
}

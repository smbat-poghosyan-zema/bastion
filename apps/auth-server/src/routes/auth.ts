import {
  signInRequestSchema,
  signUpRequestSchema,
  refreshTokenRequestSchema,
  revokeTokenRequestSchema,
  logoutRequestSchema,
  registerTenantRequestSchema,
  AuthenticationError,
  API_VERSION,
} from '@bastion/auth-types';

import { requireAuth } from '../plugins/auth.js';

import type { AuthService } from '../services/auth-service.js';
import type { FastifyPluginAsync } from 'fastify';

/** Options for registering auth routes. */
export interface AuthRoutesOptions {
  readonly authService: AuthService;
}

/**
 * Registers all authentication routes under /api/v1/auth.
 *
 * @param fastify - Fastify application instance
 * @param options - Route options containing injected auth service
 */
export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (fastify, options) => {
  const { authService } = options;
  const prefix = `/api/${API_VERSION}/auth`;

  fastify.post(`${prefix}/register-tenant`, async (request, reply) => {
    const body = registerTenantRequestSchema.parse(request.body);
    const ipAddress = request.ip;
    const userAgent = request.headers['user-agent'] ?? 'unknown';

    const result = await authService.registerTenant(body, ipAddress, userAgent);
    fastify.log.info(
      { tenantId: result.tenant['id'], userId: result.user['id'] },
      'Tenant registered',
    );
    reply.status(201);
    return { data: result };
  });

  fastify.post(`${prefix}/sign-in`, async (request, reply) => {
    const body = signInRequestSchema.parse(request.body);
    const tenantId = requireTenantId(request.tenantId);
    const ipAddress = request.ip;
    const userAgent = request.headers['user-agent'] ?? 'unknown';

    const result = await authService.signIn(body, tenantId, ipAddress, userAgent);
    reply.status(200);
    return result;
  });

  fastify.post(`${prefix}/sign-up`, async (request, reply) => {
    const body = signUpRequestSchema.parse(request.body);
    const tenantId = requireTenantId(request.tenantId);
    const ipAddress = request.ip;
    const userAgent = request.headers['user-agent'] ?? 'unknown';

    const result = await authService.signUp(body, tenantId, ipAddress, userAgent);
    reply.status(201);
    return result;
  });

  fastify.post(`${prefix}/refresh`, async (request, reply) => {
    const body = refreshTokenRequestSchema.parse(request.body);
    const tenantId = requireTenantId(request.tenantId);

    const result = await authService.refreshTokens(body.refreshToken, tenantId);
    reply.status(200);
    return result;
  });

  fastify.post(`${prefix}/revoke`, async (request, reply) => {
    const body = revokeTokenRequestSchema.parse(request.body);
    const tenantId = requireTenantId(request.tenantId);

    await authService.revokeToken(body.token, body.tokenTypeHint, tenantId);
    reply.status(200);
    return { success: true };
  });

  fastify.post(`${prefix}/logout`, { preHandler: [requireAuth] }, async (request, reply) => {
    const body = logoutRequestSchema.parse(request.body);
    const user = request.user;
    if (user === null) {
      throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
    }
    const tenantId = requireTenantId(request.tenantId);

    await authService.logout(user.sub, tenantId, request.sessionId, body.refreshToken);
    reply.status(200);
    return { success: true };
  });

  fastify.post(`${prefix}/password-reset/request`, async (request, reply) => {
    const body = request.body as { email?: string };
    if (typeof body.email !== 'string' || body.email.length === 0) {
      reply.status(400);
      return { error: { code: 'VALIDATION_ERROR', message: 'Email is required.' } };
    }
    const tenantId = requireTenantId(request.tenantId);

    // SECURITY: Always return 200 to prevent email enumeration
    await authService.requestPasswordReset(body.email, tenantId);
    reply.status(200);
    return { message: 'If the email exists, a reset link has been sent.' };
  });

  fastify.post(`${prefix}/password-reset/confirm`, async (request, reply) => {
    const body = request.body as { token?: string; newPassword?: string };
    if (typeof body.token !== 'string' || typeof body.newPassword !== 'string') {
      reply.status(400);
      return {
        error: { code: 'VALIDATION_ERROR', message: 'Token and new password are required.' },
      };
    }
    const tenantId = requireTenantId(request.tenantId);

    await authService.resetPassword(body.token, body.newPassword, tenantId);
    reply.status(200);
    return { message: 'Password has been reset successfully.' };
  });

  fastify.post(`${prefix}/verify-email`, async (request, reply) => {
    const body = request.body as { token?: string };
    if (typeof body.token !== 'string') {
      reply.status(400);
      return { error: { code: 'VALIDATION_ERROR', message: 'Verification token is required.' } };
    }
    const tenantId = requireTenantId(request.tenantId);

    await authService.verifyEmail(body.token, tenantId);
    reply.status(200);
    return { message: 'Email has been verified successfully.' };
  });
};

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

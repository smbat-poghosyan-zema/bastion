import {
  totpEnrollRequestSchema,
  totpVerifyEnrollRequestSchema,
  mfaVerifyRequestSchema,
  AuthenticationError,
  API_VERSION,
} from '@bastion/auth-types';

import { requireAuth } from '../plugins/auth.js';

import type { MFAServerService } from '../services/mfa-service.js';
import type { FastifyPluginAsync } from 'fastify';

/** Options for registering MFA routes. */
export interface MFARoutesOptions {
  readonly mfaServerService: MFAServerService;
}

/**
 * Registers all MFA routes under /api/v1/mfa.
 *
 * @param fastify - Fastify application instance
 * @param options - Route options containing injected MFA server service
 */
export const mfaRoutes: FastifyPluginAsync<MFARoutesOptions> = async (fastify, options) => {
  const { mfaServerService } = options;
  const prefix = `/api/${API_VERSION}/mfa`;

  fastify.get(`${prefix}/status`, { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user;
    if (user === null) {
      throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
    }

    const status = await mfaServerService.getStatus(user.sub);
    reply.status(200);
    return status;
  });

  fastify.post(`${prefix}/totp/enroll`, { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user;
    if (user === null) {
      throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
    }
    const tenantId = requireTenantId(request.tenantId);
    const body = totpEnrollRequestSchema.parse(request.body);

    const result = await mfaServerService.enrollTOTP(user.sub, tenantId, body.accountName);
    reply.status(200);
    return result;
  });

  fastify.post(`${prefix}/totp/verify`, { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user;
    if (user === null) {
      throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
    }
    const tenantId = requireTenantId(request.tenantId);
    const body = totpVerifyEnrollRequestSchema.parse(request.body);

    await mfaServerService.verifyTOTPEnrollment(
      user.sub,
      tenantId,
      body.enrollmentToken,
      body.code,
    );
    reply.status(200);
    return { message: 'TOTP enrollment verified successfully.' };
  });

  fastify.delete(`${prefix}/totp`, { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user;
    if (user === null) {
      throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
    }
    const tenantId = requireTenantId(request.tenantId);

    await mfaServerService.disableTOTP(user.sub, tenantId);
    reply.status(200);
    return { message: 'TOTP has been disabled.' };
  });

  fastify.post(`${prefix}/backup-codes`, { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user;
    if (user === null) {
      throw new AuthenticationError('Authentication is required.', 'AUTH_REQUIRED');
    }
    const tenantId = requireTenantId(request.tenantId);

    const result = await mfaServerService.generateBackupCodes(user.sub, tenantId);
    reply.status(200);
    return result;
  });

  fastify.post(`${prefix}/verify`, async (request, reply) => {
    const body = mfaVerifyRequestSchema.parse(request.body);

    const result = await mfaServerService.verifyChallenge(
      body.mfaChallengeToken,
      body.method,
      body.code,
    );
    reply.status(200);
    return result;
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

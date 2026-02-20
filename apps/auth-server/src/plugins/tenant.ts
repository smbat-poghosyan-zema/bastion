import { TenantError } from '@bastion/auth-types';

import type { FastifyPluginAsync, FastifyRequest, preHandlerHookHandler } from 'fastify';

/** Tenant lookup service used to validate tenant IDs extracted from requests. */
export interface TenantResolver {
  exists: (tenantId: string) => Promise<boolean>;
}

/** Options controlling tenant middleware behavior. */
export interface TenantPluginOptions {
  readonly resolver?: TenantResolver;
  readonly cacheTtlSeconds?: number;
}

/**
 * Extracts tenant context from headers or authenticated claims and validates existence.
 *
 * @param fastify - Fastify application instance.
 * @param options - Plugin options.
 */
export const tenantPlugin: FastifyPluginAsync<TenantPluginOptions> = async (fastify, options) => {
  if (!fastify.hasRequestDecorator('tenantId')) {
    fastify.decorateRequest('tenantId', null);
  }

  const cacheTtlSeconds = options.cacheTtlSeconds ?? 300;
  const resolver = options.resolver ?? createDefaultTenantResolver();

  fastify.addHook('preHandler', async (request) => {
    const tenantId = resolveTenantId(request);
    request.tenantId = tenantId;

    if (tenantId === null) {
      return;
    }

    const cacheKey = `${fastify.config.valkey.keyPrefix}tenant:${tenantId}`;
    const cacheHit = await fastify.valkey?.get(cacheKey);

    if (cacheHit === '1') {
      return;
    }

    if (cacheHit === '0') {
      throw new TenantError('Tenant is invalid or unavailable.', 'TENANT_NOT_FOUND');
    }

    const exists = await resolver.exists(tenantId);
    await fastify.valkey?.set(cacheKey, exists ? '1' : '0', 'EX', cacheTtlSeconds);

    if (!exists) {
      throw new TenantError('Tenant is invalid or unavailable.', 'TENANT_NOT_FOUND');
    }
  });
};

/**
 * Ensures a request has an established tenant context.
 *
 * @returns Fastify preHandler hook.
 */
export function requireTenant(): preHandlerHookHandler {
  return async (request) => {
    if (request.tenantId === null) {
      throw new TenantError('Tenant context is required.', 'TENANT_REQUIRED');
    }
  };
}

function createDefaultTenantResolver(): TenantResolver {
  return {
    async exists(_tenantId: string): Promise<boolean> {
      return true;
    },
  };
}

function resolveTenantId(request: FastifyRequest): string | null {
  const headerTenantId = readHeaderTenantId(request.headers['x-tenant-id']);
  const claimTenantId = request.user?.tenantId;
  const tenantId = headerTenantId ?? claimTenantId;

  if (tenantId === undefined || tenantId.trim().length === 0) {
    return null;
  }

  return tenantId.trim();
}

function readHeaderTenantId(header: string | string[] | undefined): string | undefined {
  if (typeof header === 'string') {
    return header;
  }

  if (Array.isArray(header) && header.length > 0) {
    return header[0];
  }

  return undefined;
}

Object.defineProperty(tenantPlugin, Symbol.for('skip-override'), {
  value: true,
});

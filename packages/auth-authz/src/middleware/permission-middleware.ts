/**
 * Permission-checking middleware for Fastify routes.
 * Provides decorators that enforce authorization checks before route handlers execute.
 *
 * @module permission-middleware
 */

import { AuthorizationError } from '@bastion/auth-types';

import type { AuthzClient } from '../client/openfga-client.js';
import type { Logger, ObjectExtractor, PermissionContextExtractor } from '../types.js';

/** Dependencies required by the permission middleware. */
export interface PermissionMiddlewareDeps<TRequest> {
  /** The authorization client to use for permission checks. */
  readonly authzClient: AuthzClient;
  /** Extracts permission context (userId, tenantId) from the request. */
  readonly extractContext: PermissionContextExtractor<TRequest>;
  /** Logger instance for structured logging. */
  readonly logger: Logger;
}

/** A middleware function that takes a request and throws on denial. */
export type PermissionMiddleware<TRequest> = (request: TRequest) => Promise<void>;

/**
 * Creates middleware that requires a single permission (relation) on an object.
 * If the user does not have the required relation, an AuthorizationError is thrown.
 *
 * @param deps - Middleware dependencies
 * @param relation - The required relation (e.g., "can_read")
 * @param extractObject - Function to extract the object identifier from the request
 * @returns Middleware function that checks the permission
 * @throws AuthorizationError when the user lacks the required permission
 */
export function requirePermission<TRequest>(
  deps: PermissionMiddlewareDeps<TRequest>,
  relation: string,
  extractObject: ObjectExtractor<TRequest>,
): PermissionMiddleware<TRequest> {
  const { authzClient, extractContext, logger } = deps;

  return async (request: TRequest): Promise<void> => {
    const context = extractContext(request);
    const object = extractObject(request);
    const user = `user:${context.userId}`;

    logger.debug(
      { userId: context.userId, tenantId: context.tenantId, relation, object },
      'Checking permission',
    );

    const allowed = await authzClient.check({ user, relation, object });

    if (!allowed) {
      logger.warn(
        { userId: context.userId, tenantId: context.tenantId, relation, object },
        'Permission denied',
      );
      throw new AuthorizationError(
        'You do not have permission to perform this action',
        'AUTHZ_PERMISSION_DENIED',
        { relation, object },
      );
    }

    logger.debug(
      { userId: context.userId, tenantId: context.tenantId, relation, object },
      'Permission granted',
    );
  };
}

/**
 * Creates middleware that requires at least one of the specified permissions.
 * The user must have ANY of the listed relations to the object.
 *
 * @param deps - Middleware dependencies
 * @param relations - Array of relations where at least one must be satisfied
 * @param extractObject - Function to extract the object identifier from the request
 * @returns Middleware function that checks for any matching permission
 * @throws AuthorizationError when the user lacks all of the specified permissions
 */
export function requireAnyPermission<TRequest>(
  deps: PermissionMiddlewareDeps<TRequest>,
  relations: readonly string[],
  extractObject: ObjectExtractor<TRequest>,
): PermissionMiddleware<TRequest> {
  const { authzClient, extractContext, logger } = deps;

  return async (request: TRequest): Promise<void> => {
    if (relations.length === 0) {
      throw new AuthorizationError(
        'No permissions specified for authorization check',
        'AUTHZ_NO_PERMISSIONS_SPECIFIED',
      );
    }

    const context = extractContext(request);
    const object = extractObject(request);
    const user = `user:${context.userId}`;

    logger.debug(
      { userId: context.userId, tenantId: context.tenantId, relations, object },
      'Checking any permission',
    );

    const checks = relations.map((relation) => ({
      user,
      relation,
      object,
    }));

    const results = await authzClient.batchCheck(checks);
    const anyAllowed = results.some((r) => r.allowed);

    if (!anyAllowed) {
      logger.warn(
        { userId: context.userId, tenantId: context.tenantId, relations, object },
        'All permissions denied',
      );
      throw new AuthorizationError(
        'You do not have permission to perform this action',
        'AUTHZ_PERMISSION_DENIED',
        { relations: [...relations], object },
      );
    }

    logger.debug(
      { userId: context.userId, tenantId: context.tenantId, relations, object },
      'At least one permission granted',
    );
  };
}

/**
 * Creates middleware that requires all of the specified permissions.
 * The user must have ALL of the listed relations to the object.
 *
 * @param deps - Middleware dependencies
 * @param relations - Array of relations that must all be satisfied
 * @param extractObject - Function to extract the object identifier from the request
 * @returns Middleware function that checks all permissions are granted
 * @throws AuthorizationError when the user lacks any of the specified permissions
 */
export function requireAllPermissions<TRequest>(
  deps: PermissionMiddlewareDeps<TRequest>,
  relations: readonly string[],
  extractObject: ObjectExtractor<TRequest>,
): PermissionMiddleware<TRequest> {
  const { authzClient, extractContext, logger } = deps;

  return async (request: TRequest): Promise<void> => {
    if (relations.length === 0) {
      throw new AuthorizationError(
        'No permissions specified for authorization check',
        'AUTHZ_NO_PERMISSIONS_SPECIFIED',
      );
    }

    const context = extractContext(request);
    const object = extractObject(request);
    const user = `user:${context.userId}`;

    logger.debug(
      { userId: context.userId, tenantId: context.tenantId, relations, object },
      'Checking all permissions',
    );

    const checks = relations.map((relation) => ({
      user,
      relation,
      object,
    }));

    const results = await authzClient.batchCheck(checks);
    const deniedRelations = results.filter((r) => !r.allowed).map((r) => r.request.relation);

    if (deniedRelations.length > 0) {
      logger.warn(
        { userId: context.userId, tenantId: context.tenantId, deniedRelations, object },
        'Some permissions denied',
      );
      throw new AuthorizationError(
        'You do not have all required permissions to perform this action',
        'AUTHZ_PERMISSION_DENIED',
        { deniedRelations, object },
      );
    }

    logger.debug(
      { userId: context.userId, tenantId: context.tenantId, relations, object },
      'All permissions granted',
    );
  };
}

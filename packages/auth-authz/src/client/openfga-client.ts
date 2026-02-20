/**
 * OpenFGA client wrapper for the Bastion authorization layer.
 * Provides a simplified, type-safe interface over the @openfga/sdk.
 *
 * @module openfga-client
 */

import { InternalError } from '@bastion/auth-types';
import { OpenFgaClient } from '@openfga/sdk';

import type {
  AuthzClientConfig,
  CheckRequest,
  CheckResult,
  ListObjectsRequest,
  ListRelationsRequest,
  Logger,
  RelationshipTuple,
} from '../types.js';
import type { WriteAuthorizationModelRequest } from '@openfga/sdk';

/** Dependencies required by the authz client. */
export interface AuthzClientDeps {
  /** Client configuration for OpenFGA. */
  readonly config: AuthzClientConfig;
  /** Logger instance for structured logging. */
  readonly logger: Logger;
}

/** The authorization client interface returned by the factory. */
export interface AuthzClient {
  /**
   * Checks whether a user has a specific relation to an object.
   *
   * @param request - The permission check request
   * @returns Whether the user is allowed
   * @throws AuthorizationError when the check fails due to client error
   * @throws InternalError when the check fails due to infrastructure error
   */
  check(request: CheckRequest): Promise<boolean>;

  /**
   * Performs multiple permission checks in a single batch.
   *
   * @param requests - Array of permission check requests
   * @returns Array of check results corresponding to each request
   * @throws InternalError when the batch check fails
   */
  batchCheck(requests: readonly CheckRequest[]): Promise<readonly CheckResult[]>;

  /**
   * Lists all objects of a given type that a user has a specific relation to.
   *
   * @param request - The list objects request
   * @returns Array of object IDs the user has access to
   * @throws InternalError when the list operation fails
   */
  listObjects(request: ListObjectsRequest): Promise<readonly string[]>;

  /**
   * Lists all relations a user has to a specific object.
   *
   * @param request - The list relations request
   * @returns Array of relation names
   * @throws InternalError when the list operation fails
   */
  listRelations(request: ListRelationsRequest): Promise<readonly string[]>;

  /**
   * Writes a relationship tuple to the authorization store.
   *
   * @param tuple - The relationship tuple to write
   * @throws InternalError when the write operation fails
   */
  writeTuple(tuple: RelationshipTuple): Promise<void>;

  /**
   * Deletes a relationship tuple from the authorization store.
   *
   * @param tuple - The relationship tuple to delete
   * @throws InternalError when the delete operation fails
   */
  deleteTuple(tuple: RelationshipTuple): Promise<void>;

  /**
   * Writes a new authorization model to the store.
   *
   * @param model - The authorization model request body
   * @returns The ID of the newly created authorization model
   * @throws InternalError when the write operation fails
   */
  writeModel(model: WriteAuthorizationModelRequest): Promise<string>;

  /**
   * Initializes the OpenFGA store by creating it if needed and writing the model.
   * Returns the store ID and authorization model ID.
   *
   * @param storeName - The name for the store
   * @param model - The authorization model to write
   * @returns The store ID and authorization model ID
   * @throws InternalError when initialization fails
   */
  initializeStore(
    storeName: string,
    model: WriteAuthorizationModelRequest,
  ): Promise<{ storeId: string; authorizationModelId: string }>;
}

/**
 * Creates a new authorization client wrapping the OpenFGA SDK.
 *
 * @param deps - Dependencies including config and logger
 * @returns An AuthzClient instance
 */
export function createAuthzClient(deps: AuthzClientDeps): AuthzClient {
  const { config, logger } = deps;

  // WHY: exactOptionalPropertyTypes requires we only pass authorizationModelId when defined
  const fgaConfig =
    config.authorizationModelId !== undefined
      ? {
          apiUrl: config.apiUrl,
          storeId: config.storeId,
          authorizationModelId: config.authorizationModelId,
        }
      : { apiUrl: config.apiUrl, storeId: config.storeId };
  const client = new OpenFgaClient(fgaConfig);

  return {
    async check(request: CheckRequest): Promise<boolean> {
      logger.debug({ request }, 'Performing authorization check');

      try {
        const response = await client.check({
          user: request.user,
          relation: request.relation,
          object: request.object,
        });

        const allowed = response.allowed ?? false;

        logger.debug({ request, allowed }, 'Authorization check completed');

        return allowed;
      } catch (error: unknown) {
        logger.error(
          { request, error: error instanceof Error ? error.message : String(error) },
          'Authorization check failed',
        );
        throw new InternalError('Authorization check failed', 'AUTHZ_CHECK_FAILED', {
          user: request.user,
          relation: request.relation,
          object: request.object,
        });
      }
    },

    async batchCheck(requests: readonly CheckRequest[]): Promise<readonly CheckResult[]> {
      if (requests.length === 0) {
        return [];
      }

      logger.debug({ count: requests.length }, 'Performing batch authorization check');

      try {
        const checks = requests.map((req) => ({
          user: req.user,
          relation: req.relation,
          object: req.object,
        }));

        const response = await client.batchCheck({ checks });

        const results: CheckResult[] = response.result.map((item, index) => ({
          allowed: item.allowed,
          // SAFETY: index is guaranteed to be within bounds since response.result maps 1:1 with input
          request: requests[index] as CheckRequest,
        }));

        logger.debug(
          { count: requests.length, results: results.map((r) => r.allowed) },
          'Batch authorization check completed',
        );

        return results;
      } catch (error: unknown) {
        logger.error(
          { count: requests.length, error: error instanceof Error ? error.message : String(error) },
          'Batch authorization check failed',
        );
        throw new InternalError('Batch authorization check failed', 'AUTHZ_BATCH_CHECK_FAILED', {
          count: requests.length,
        });
      }
    },

    async listObjects(request: ListObjectsRequest): Promise<readonly string[]> {
      logger.debug({ request }, 'Listing authorized objects');

      try {
        const response = await client.listObjects({
          user: request.user,
          relation: request.relation,
          type: request.type,
        });

        const objects = response.objects;

        logger.debug({ request, count: objects.length }, 'Listed authorized objects');

        return objects;
      } catch (error: unknown) {
        logger.error(
          { request, error: error instanceof Error ? error.message : String(error) },
          'List objects failed',
        );
        throw new InternalError('Failed to list authorized objects', 'AUTHZ_LIST_OBJECTS_FAILED', {
          user: request.user,
          relation: request.relation,
          type: request.type,
        });
      }
    },

    async listRelations(request: ListRelationsRequest): Promise<readonly string[]> {
      logger.debug({ request }, 'Listing user relations');

      try {
        const response = await client.listRelations({
          user: request.user,
          object: request.object,
          relations: [...request.relations],
        });

        const relations = response.relations;

        logger.debug({ request, count: relations.length }, 'Listed user relations');

        return relations;
      } catch (error: unknown) {
        logger.error(
          { request, error: error instanceof Error ? error.message : String(error) },
          'List relations failed',
        );
        throw new InternalError('Failed to list user relations', 'AUTHZ_LIST_RELATIONS_FAILED', {
          user: request.user,
          object: request.object,
        });
      }
    },

    async writeTuple(tuple: RelationshipTuple): Promise<void> {
      logger.debug({ tuple }, 'Writing relationship tuple');

      try {
        await client.write({
          writes: [{ user: tuple.user, relation: tuple.relation, object: tuple.object }],
        });

        logger.info({ tuple }, 'Relationship tuple written');
      } catch (error: unknown) {
        logger.error(
          { tuple, error: error instanceof Error ? error.message : String(error) },
          'Write tuple failed',
        );
        throw new InternalError('Failed to write relationship tuple', 'AUTHZ_WRITE_TUPLE_FAILED', {
          user: tuple.user,
          relation: tuple.relation,
          object: tuple.object,
        });
      }
    },

    async deleteTuple(tuple: RelationshipTuple): Promise<void> {
      logger.debug({ tuple }, 'Deleting relationship tuple');

      try {
        await client.write({
          deletes: [{ user: tuple.user, relation: tuple.relation, object: tuple.object }],
        });

        logger.info({ tuple }, 'Relationship tuple deleted');
      } catch (error: unknown) {
        logger.error(
          { tuple, error: error instanceof Error ? error.message : String(error) },
          'Delete tuple failed',
        );
        throw new InternalError(
          'Failed to delete relationship tuple',
          'AUTHZ_DELETE_TUPLE_FAILED',
          { user: tuple.user, relation: tuple.relation, object: tuple.object },
        );
      }
    },

    async writeModel(model: WriteAuthorizationModelRequest): Promise<string> {
      logger.debug({}, 'Writing authorization model');

      try {
        const response = await client.writeAuthorizationModel(model);
        const modelId = response.authorization_model_id;

        logger.info({ authorizationModelId: modelId }, 'Authorization model written');

        return modelId;
      } catch (error: unknown) {
        logger.error(
          { error: error instanceof Error ? error.message : String(error) },
          'Write authorization model failed',
        );
        throw new InternalError('Failed to write authorization model', 'AUTHZ_WRITE_MODEL_FAILED');
      }
    },

    async initializeStore(
      storeName: string,
      model: WriteAuthorizationModelRequest,
    ): Promise<{ storeId: string; authorizationModelId: string }> {
      logger.info({ storeName }, 'Initializing OpenFGA store');

      try {
        const storeResponse = await client.createStore({ name: storeName });
        const storeId = storeResponse.id;

        // SECURITY: Update the client's store ID for subsequent calls
        client.storeId = storeId;

        const modelResponse = await client.writeAuthorizationModel(model);
        const authorizationModelId = modelResponse.authorization_model_id;

        client.authorizationModelId = authorizationModelId;

        logger.info({ storeId, authorizationModelId }, 'OpenFGA store initialized');

        return { storeId, authorizationModelId };
      } catch (error: unknown) {
        logger.error(
          { storeName, error: error instanceof Error ? error.message : String(error) },
          'Store initialization failed',
        );
        throw new InternalError(
          'Failed to initialize authorization store',
          'AUTHZ_INIT_STORE_FAILED',
          { storeName },
        );
      }
    },
  };
}

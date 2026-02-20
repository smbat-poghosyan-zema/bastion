/**
 * Shared types for the @bastion/auth-authz package.
 * Defines the interfaces used by the OpenFGA client wrapper and permission middleware.
 */

/** Configuration required to initialize the OpenFGA client. */
export interface AuthzClientConfig {
  /** OpenFGA API URL (e.g., http://localhost:8080). */
  readonly apiUrl: string;
  /** OpenFGA store ID. */
  readonly storeId: string;
  /** OpenFGA authorization model ID (optional; resolved at write-model time). */
  readonly authorizationModelId?: string | undefined;
}

/** Logger interface matching Pino's method signatures. */
export interface Logger {
  /** Log informational messages. */
  info(obj: Record<string, unknown>, msg?: string): void;
  /** Log error-level messages. */
  error(obj: Record<string, unknown>, msg?: string): void;
  /** Log debug-level messages. */
  debug(obj: Record<string, unknown>, msg?: string): void;
  /** Log warning-level messages. */
  warn(obj: Record<string, unknown>, msg?: string): void;
}

/** A single permission-check request. */
export interface CheckRequest {
  /** The user performing the action (e.g., "user:abc123"). */
  readonly user: string;
  /** The relation/permission to check (e.g., "can_read"). */
  readonly relation: string;
  /** The object being accessed (e.g., "api_resource:xyz789"). */
  readonly object: string;
}

/** Result of a single permission check. */
export interface CheckResult {
  /** Whether the user has the specified relation to the object. */
  readonly allowed: boolean;
  /** The original request that produced this result. */
  readonly request: CheckRequest;
}

/** A relationship tuple to write or delete. */
export interface RelationshipTuple {
  /** The user (subject) in the relationship. */
  readonly user: string;
  /** The relation between user and object. */
  readonly relation: string;
  /** The object in the relationship. */
  readonly object: string;
}

/** Options for listing objects. */
export interface ListObjectsRequest {
  /** The user to list objects for. */
  readonly user: string;
  /** The relation to filter by. */
  readonly relation: string;
  /** The type of objects to list (e.g., "api_resource"). */
  readonly type: string;
}

/** Options for listing relations a user has to an object. */
export interface ListRelationsRequest {
  /** The user to check relations for. */
  readonly user: string;
  /** The object to check relations against. */
  readonly object: string;
  /** The relations to check. */
  readonly relations: readonly string[];
}

/** The OpenFGA authorization model structure. */
export interface AuthorizationModel {
  /** Schema version (e.g., "1.1"). */
  readonly schema_version: string;
  /** Type definitions in the model. */
  readonly type_definitions: readonly TypeDefinition[];
}

/** A type definition within the authorization model. */
export interface TypeDefinition {
  /** The type name (e.g., "user", "organization"). */
  readonly type: string;
  /** Relations defined on this type. */
  readonly relations?: Readonly<Record<string, unknown>> | undefined;
  /** Metadata for the type's relations. */
  readonly metadata?: Readonly<Record<string, unknown>> | null | undefined;
}

/** Context extracted from a request for permission checking. */
export interface PermissionContext {
  /** The user identifier (e.g., "user:abc123"). */
  readonly userId: string;
  /** The tenant identifier for multi-tenant scoping. */
  readonly tenantId: string;
}

/** Function that extracts permission context from a request. */
export type PermissionContextExtractor<TRequest> = (request: TRequest) => PermissionContext;

/** Function that extracts the object identifier from a request. */
export type ObjectExtractor<TRequest> = (request: TRequest) => string;

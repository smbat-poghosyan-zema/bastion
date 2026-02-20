// Client
export { createAuthzClient } from './client/openfga-client.js';
export type { AuthzClient, AuthzClientDeps } from './client/openfga-client.js';

// Middleware
export {
  requirePermission,
  requireAnyPermission,
  requireAllPermissions,
} from './middleware/permission-middleware.js';
export type {
  PermissionMiddleware,
  PermissionMiddlewareDeps,
} from './middleware/permission-middleware.js';

// Models
export { loadAuthorizationModel, validateModel } from './models/model-loader.js';

// Types
export type {
  AuthzClientConfig,
  AuthorizationModel,
  CheckRequest,
  CheckResult,
  ListObjectsRequest,
  ListRelationsRequest,
  Logger,
  ObjectExtractor,
  PermissionContext,
  PermissionContextExtractor,
  RelationshipTuple,
  TypeDefinition,
} from './types.js';

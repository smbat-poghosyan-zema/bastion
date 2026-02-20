# @bastion/auth-authz

OpenFGA integration layer for the Bastion authentication and authorization platform. Provides a type-safe client wrapper, permission-checking middleware, and authorization model management.

## Purpose

This package encapsulates all authorization logic using [OpenFGA](https://openfga.dev/) as the fine-grained authorization engine. It provides:

- A simplified client wrapper over the `@openfga/sdk`
- Permission middleware for route-level authorization checks
- Authorization model loading and validation utilities

## API

### Client (`createAuthzClient`)

```typescript
import { createAuthzClient } from '@bastion/auth-authz';

const authzClient = createAuthzClient({
  config: { apiUrl: 'http://localhost:8080', storeId: 'store-123' },
  logger: pinoLogger,
});

// Single check
const allowed = await authzClient.check({
  user: 'user:abc',
  relation: 'can_read',
  object: 'api_resource:xyz',
});

// Batch check
const results = await authzClient.batchCheck([
  { user: 'user:abc', relation: 'can_read', object: 'api_resource:xyz' },
  { user: 'user:abc', relation: 'can_write', object: 'api_resource:xyz' },
]);

// List objects a user can access
const objects = await authzClient.listObjects({
  user: 'user:abc',
  relation: 'can_read',
  type: 'api_resource',
});

// List relations a user has on an object
const relations = await authzClient.listRelations({
  user: 'user:abc',
  object: 'api_resource:xyz',
  relations: ['can_read', 'can_write', 'can_delete'],
});

// Write/delete tuples
await authzClient.writeTuple({ user: 'user:abc', relation: 'viewer', object: 'application:app1' });
await authzClient.deleteTuple({ user: 'user:abc', relation: 'viewer', object: 'application:app1' });

// Write authorization model
const modelId = await authzClient.writeModel(modelRequest);

// Initialize store (create store + write model)
const { storeId, authorizationModelId } = await authzClient.initializeStore(
  'bastion',
  modelRequest,
);
```

### Middleware

```typescript
import {
  requirePermission,
  requireAnyPermission,
  requireAllPermissions,
} from '@bastion/auth-authz';

const deps = {
  authzClient,
  extractContext: (req) => ({ userId: req.user.id, tenantId: req.headers['x-tenant-id'] }),
  logger: pinoLogger,
};

// Require a single permission
const checkRead = requirePermission(deps, 'can_read', (req) => `api_resource:${req.params.id}`);

// Require any of several permissions
const checkReadOrWrite = requireAnyPermission(
  deps,
  ['can_read', 'can_write'],
  (req) => `api_resource:${req.params.id}`,
);

// Require all permissions
const checkReadAndWrite = requireAllPermissions(
  deps,
  ['can_read', 'can_write'],
  (req) => `api_resource:${req.params.id}`,
);
```

### Model Loader

```typescript
import { loadAuthorizationModel, validateModel } from '@bastion/auth-authz';

const model = loadAuthorizationModel(jsonData);
validateModel(model); // throws ValidationError if invalid
```

## Configuration

| Variable                         | Description              | Required                  |
| -------------------------------- | ------------------------ | ------------------------- |
| `OPENFGA_API_URL`                | OpenFGA API endpoint     | Yes                       |
| `OPENFGA_STORE_ID`               | OpenFGA store identifier | Yes                       |
| `OPENFGA_AUTHORIZATION_MODEL_ID` | Authorization model ID   | No (set after writeModel) |

## Testing

```bash
pnpm --filter @bastion/auth-authz test           # Run tests
pnpm --filter @bastion/auth-authz test:coverage   # Run with coverage
pnpm --filter @bastion/auth-authz typecheck       # Type checking
```

## Architecture Decisions

- **OpenFGA over Casbin/OPA**: OpenFGA provides a purpose-built fine-grained authorization model (based on Google Zanzibar) with native support for relationship-based access control, which aligns with Bastion's multi-tenant hierarchy.
- **Wrapper pattern**: The `createAuthzClient` factory wraps the OpenFGA SDK to provide a simpler interface, consistent error handling via `BastionError`, and structured logging.
- **Middleware pattern**: Permission middleware uses dependency injection and generic request types to remain framework-agnostic while being easily integrated with Fastify.

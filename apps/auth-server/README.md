# @bastion/auth-server

Fastify application shell for the Bastion authentication service.

## Purpose

`@bastion/auth-server` hosts the HTTP runtime for auth features. This shell provides validated configuration loading, core platform plugins, middleware, and health/readiness routes. Business auth routes are intentionally not implemented in this step.

## API

- `createApp(options?: CreateAppOptions): Promise<FastifyInstance>`
- `start(options?: StartOptions): Promise<void>`
- `loadConfig(env?: Record<string, string | undefined>, options?: LoadConfigOptions): AppConfig`

## Usage

```ts
import { createApp, start } from './src/server.js';

const app = await createApp();
await app.listen({ host: '0.0.0.0', port: 3000 });

// or
await start();
```

## Configuration

Validated via `src/config/index.ts` (Zod):

- Database: `DATABASE_URL`, `DATABASE_POOL_MIN`, `DATABASE_POOL_MAX`
- Valkey: `VALKEY_URL`, `VALKEY_KEY_PREFIX`
- Logto: `LOGTO_ENDPOINT`, `LOGTO_APP_ID`, `LOGTO_APP_SECRET`, `LOGTO_MANAGEMENT_API_RESOURCE`
- OpenFGA: `OPENFGA_API_URL`, `OPENFGA_STORE_ID`
- Token: `JWT_SIGNING_ALGORITHM`, `JWT_ACCESS_TOKEN_TTL`, `JWT_REFRESH_TOKEN_TTL`, `JWT_ISSUER`
- Server: `PORT`, `HOST`, `NODE_ENV`, `LOG_LEVEL`, `CORS_ORIGINS`
- Observability: `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME`

## Testing

```bash
pnpm --filter @bastion/auth-server test
pnpm --filter @bastion/auth-server test:coverage
pnpm --filter @bastion/auth-server typecheck
```

## Architecture Decisions

- Plugin registration order follows the PromptBook shell sequence.
- External dependencies (DB/Valkey/auth verification) are injectable in tests for deterministic coverage.
- Readiness checks are collected centrally and consumed by `/health/ready`.

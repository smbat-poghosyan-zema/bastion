# AGENTS.md — AI Agent Operating Manual

## AuthN/AuthZ Platform: "Bastion"

> This document governs ALL AI coding agents working on this project.
> Every agent MUST read this file in full before writing any code.
> Violations of these rules invalidate the work — no exceptions.

---

## 1. Project Identity

| Field              | Value                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------- |
| **Project Name**   | Bastion                                                                               |
| **Purpose**        | Self-hosted, cloud-agnostic, multi-tenant Authentication & Authorization microservice |
| **Runtime**        | Node.js 22 LTS (TypeScript 5.6+ strict mode)                                          |
| **IdP**            | Direct OAuth via Arctic (no external IdP)                                             |
| **AuthZ Engine**   | OpenFGA (CNCF Incubating)                                                             |
| **Database**       | PostgreSQL 17 (shared-schema + RLS)                                                   |
| **Cache/Sessions** | Valkey 8.x (via ioredis)                                                              |
| **ORM**            | Drizzle ORM                                                                           |
| **Token Library**  | jose (by @panva)                                                                      |
| **OIDC Client**    | Arctic v3.x (direct OAuth)                                                            |
| **WebAuthn**       | SimpleWebAuthn                                                                        |
| **Logging**        | Pino                                                                                  |
| **Observability**  | OpenTelemetry SDK 2.0                                                                 |
| **Secrets**        | Infisical (self-hosted)                                                               |
| **Monorepo**       | Turborepo                                                                             |
| **License**        | MIT (platform code)                                                                   |

---

## 2. Golden Rules (Non-Negotiable)

```
RULE 1:  No code without tests. Every function, route, and module ships with tests.
RULE 2:  No merge with failing tests. CI is sacred. Red pipeline = stop everything.
RULE 3:  No shortcuts on security. Auth code is the blast radius for every app.
RULE 4:  Fix broken tests FIRST. Before any new feature work, fix regressions.
RULE 5:  Type everything. No `any`. No `as unknown as X`. No type assertions except
         where genuinely unavoidable (and then with a // SAFETY: comment).
RULE 6:  Every module has a README.md explaining its purpose, API, and usage.
RULE 7:  OpenAPI spec is the source of truth. Code conforms to spec, not vice versa.
RULE 8:  Secrets never appear in code, logs, tests, or error messages.
RULE 9:  All database queries go through Drizzle. No raw SQL strings in app code.
         (Migrations are the exception — they use raw SQL for RLS policies.)
RULE 10: Log everything security-relevant. Log nothing sensitive.
```

---

## 3. Agent Roles and Collaboration Model

### 3.1 Agent Types

| Role               | Responsibility                                          | Hands Off To      |
| ------------------ | ------------------------------------------------------- | ----------------- |
| **Scaffold Agent** | Repo init, monorepo structure, configs, base tooling    | Core Agent        |
| **Core Agent**     | Auth logic, token management, session handling, crypto  | API Agent         |
| **API Agent**      | REST endpoints, middleware, request validation, OpenAPI | Integration Agent |
| **DB Agent**       | Schema design, migrations, Drizzle models, RLS policies | Core Agent        |
| **AuthZ Agent**    | OpenFGA model, permission checks, policy sync           | API Agent         |
| **Security Agent** | Rate limiting, CSRF, CORS, headers, input sanitization  | All Agents        |
| **Test Agent**     | Test infrastructure, coverage tooling, test helpers     | All Agents        |
| **Ops Agent**      | Docker, CI/CD, observability, health checks, deploy     | Final Review      |

### 3.2 Handoff Protocol

When one agent completes a prompt, it MUST:

1. Run `pnpm test` — ALL tests must pass.
2. Run `pnpm lint` — zero warnings, zero errors.
3. Run `pnpm typecheck` — zero TypeScript errors.
4. Run `pnpm test:coverage` — coverage must meet or exceed threshold.
5. Write a brief `## Handoff Note` at the bottom of the prompt's output listing:
   - Files created/modified
   - New environment variables introduced
   - Any assumptions or decisions made
   - Known gaps for the next agent to address

### 3.3 Conflict Resolution

If two parallel agents modify the same file:

1. The merge/reconciliation sub-step (defined in PromptBook) resolves conflicts.
2. The agent performing the merge runs the full test suite.
3. If tests fail after merge, the merge agent fixes them before proceeding.

---

## 4. Repository Structure

```
bastion/
├── .github/
│   └── workflows/
│       ├── ci.yml                  # Test + lint + typecheck + coverage gate
│       └── release.yml             # Semantic release
├── apps/
│   ├── auth-server/                # Main auth service (Fastify)
│   │   ├── src/
│   │   │   ├── server.ts           # App entrypoint
│   │   │   ├── config/             # Environment + feature flags
│   │   │   ├── routes/             # Fastify route modules
│   │   │   ├── middleware/         # Auth, rate-limit, CORS, etc.
│   │   │   ├── services/           # Business logic layer
│   │   │   ├── repositories/       # Data access (Drizzle queries)
│   │   │   ├── jobs/               # Background jobs (token cleanup, etc.)
│   │   │   └── plugins/            # Fastify plugins
│   │   ├── tests/
│   │   │   ├── unit/
│   │   │   ├── integration/
│   │   │   └── helpers/
│   │   ├── drizzle/
│   │   │   └── migrations/
│   │   ├── drizzle.config.ts
│   │   ├── tsconfig.json
│   │   └── package.json
│   ├── admin-api/                  # Admin management API
│   │   └── (same structure)
│   └── login-ui/                   # Custom login/consent screens (React)
├── packages/
│   ├── auth-core/                  # Core auth primitives
│   │   ├── src/
│   │   │   ├── tokens/             # JWT creation/verification, DPoP
│   │   │   ├── sessions/           # Session management
│   │   │   ├── passwords/          # Argon2id hashing, breach detection
│   │   │   ├── mfa/                # TOTP, WebAuthn
│   │   │   ├── oauth/              # OIDC flows, PKCE
│   │   │   └── crypto/             # Key management, rotation
│   │   ├── tests/
│   │   └── package.json
│   ├── auth-types/                 # Shared TypeScript types + Zod schemas
│   │   ├── src/
│   │   │   ├── models/             # User, Session, Token, Tenant, etc.
│   │   │   ├── api/                # Request/Response schemas
│   │   │   └── events/             # Event payload schemas
│   │   └── package.json
│   ├── auth-authz/                 # OpenFGA integration layer
│   │   ├── src/
│   │   │   ├── client/             # OpenFGA client wrapper
│   │   │   ├── models/             # FGA authorization model
│   │   │   └── middleware/         # Permission-checking middleware
│   │   └── package.json
│   ├── auth-db/                    # Database schemas + migrations
│   │   ├── src/
│   │   │   ├── schema/             # Drizzle table definitions
│   │   │   ├── queries/            # Reusable query builders
│   │   │   ├── seeds/              # Seed data for dev/test
│   │   │   └── connection.ts       # DB connection factory
│   │   ├── drizzle/
│   │   │   └── migrations/
│   │   └── package.json
│   ├── auth-events/                # Event bus abstraction (Valkey Streams)
│   │   └── package.json
│   ├── auth-observability/         # OTel + Pino setup, metrics
│   │   └── package.json
│   ├── auth-sdk/                   # Client SDK for consuming applications
│   │   └── package.json
│   └── openapi-spec/               # OpenAPI 3.1 specification
│       ├── spec.yaml
│       ├── generated/              # Auto-generated types
│       └── package.json
├── docker/
│   ├── docker-compose.yml          # Local dev: PG, Valkey, OpenFGA
│   ├── docker-compose.test.yml     # Test environment
│   └── Dockerfile                  # Production multi-stage build
├── scripts/
│   ├── setup.sh                    # First-time setup
│   ├── generate-types.sh           # OpenAPI → TypeScript
│   └── seed.sh                     # DB seeding
├── turbo.json
├── package.json
├── tsconfig.base.json
├── .eslintrc.cjs
├── .prettierrc
├── vitest.workspace.ts
├── AGENTS.md                       # This file
├── PromptBook.md                   # Build prompt sequence
└── README.md
```

---

## 5. Coding Standards

### 5.1 TypeScript Configuration

```jsonc
// tsconfig.base.json — ALL packages extend this
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "exactOptionalPropertyTypes": true,
    "forceConsistentCasingInFileNames": true,
    "isolatedModules": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
  },
}
```

### 5.2 Naming Conventions

| Element          | Convention                  | Example                          |
| ---------------- | --------------------------- | -------------------------------- |
| Files            | kebab-case                  | `token-service.ts`               |
| Directories      | kebab-case                  | `auth-core/`                     |
| Classes          | PascalCase                  | `TokenService`                   |
| Interfaces       | PascalCase, no `I` prefix   | `SessionConfig`                  |
| Type aliases     | PascalCase                  | `UserId`                         |
| Functions        | camelCase                   | `verifyAccessToken()`            |
| Constants        | SCREAMING_SNAKE             | `MAX_LOGIN_ATTEMPTS`             |
| Env vars         | SCREAMING_SNAKE             | `DATABASE_URL`                   |
| DB tables        | snake_case, plural          | `refresh_tokens`                 |
| DB columns       | snake_case                  | `created_at`                     |
| API routes       | kebab-case                  | `/api/v1/auth/sign-in`           |
| Zod schemas      | camelCase + `Schema` suffix | `createUserSchema`               |
| Test files       | `*.test.ts`                 | `token-service.test.ts`          |
| Test integration | `*.integration.test.ts`     | `login-flow.integration.test.ts` |

### 5.3 Import Order

Enforce via ESLint `import/order`:

1. Node.js built-ins (`node:crypto`, `node:fs`)
2. External packages (`fastify`, `drizzle-orm`)
3. Internal workspace packages (`@bastion/auth-core`)
4. Relative imports (`./utils`)
5. Type imports (`import type { ... }`)

### 5.4 Error Handling

```typescript
// ALL errors MUST extend BastionError
export class BastionError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number,
    public readonly isOperational: boolean = true,
    public readonly context?: Record<string, unknown>,
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}

// Domain errors
export class AuthenticationError extends BastionError {
  /* ... */
}
export class AuthorizationError extends BastionError {
  /* ... */
}
export class ValidationError extends BastionError {
  /* ... */
}
export class RateLimitError extends BastionError {
  /* ... */
}
export class TenantError extends BastionError {
  /* ... */
}

// NEVER: throw new Error("something went wrong")
// ALWAYS: throw new AuthenticationError("Invalid credentials", "AUTH_INVALID_CREDENTIALS", 401)
```

### 5.5 Function Design

- Max function length: **40 lines** (excluding comments/whitespace).
- Max file length: **300 lines**. If longer, split into modules.
- Max cyclomatic complexity: **10**. Use early returns and guard clauses.
- Every public function MUST have a JSDoc comment with `@param`, `@returns`, `@throws`.
- Prefer pure functions. Isolate side effects at the boundary.
- Use `Result<T, E>` pattern for operations that can fail expectedly (no try/catch for business logic).

### 5.6 Dependency Injection

Use **constructor injection** with factory functions (no DI containers):

```typescript
// Good: explicit dependencies
export function createTokenService(deps: {
  db: Database;
  cache: CacheClient;
  config: TokenConfig;
  logger: Logger;
}): TokenService {
  return {
    /* methods using deps */
  };
}

// Bad: importing globals
import { db } from '../db';
```

---

## 6. Testing Rules

### 6.1 Test Framework

- **Vitest** as the test runner (fast, TypeScript-native, ESM-first).
- **Supertest** for HTTP integration tests against Fastify.
- **testcontainers** for integration tests requiring PG/Valkey/OpenFGA.
- **msw** (Mock Service Worker) for external HTTP mocking.

### 6.2 Coverage Requirements

| Metric     | Minimum | Target |
| ---------- | ------- | ------ |
| Statements | 95%     | 99%+   |
| Branches   | 93%     | 98%+   |
| Functions  | 95%     | 99%+   |
| Lines      | 95%     | 99%+   |

Coverage is enforced in CI. If coverage drops below minimums, the pipeline FAILS.

### 6.3 Test Taxonomy

| Type            | Location             | Runs In          | Purpose                      |
| --------------- | -------------------- | ---------------- | ---------------------------- |
| **Unit**        | `tests/unit/`        | Memory only      | Pure logic, no I/O           |
| **Integration** | `tests/integration/` | Testcontainers   | DB, cache, external services |
| **Contract**    | `tests/contract/`    | Memory + OpenAPI | API contract validation      |
| **Security**    | `tests/security/`    | Integration      | Injection, auth bypass, CSRF |

### 6.4 Test Rules

```
T1:  Every function with logic gets a unit test.
T2:  Every API route gets an integration test covering happy path + error paths.
T3:  Every security-sensitive path gets an explicit security test
     (e.g., test that password is NOT in the response body).
T4:  Tests MUST NOT depend on execution order. Each test is isolated.
T5:  Tests MUST NOT use real secrets, real external services, or production data.
T6:  Test names follow: `should [expected behavior] when [condition]`
T7:  No `test.skip()` or `test.todo()` in main branch unless tracked in an issue.
T8:  Mocks and stubs are reset between tests (afterEach).
T9:  Integration tests use transactions that roll back, or use fresh testcontainers.
T10: Snapshot tests are FORBIDDEN for auth logic. Assert explicitly.
```

### 6.5 Test File Template

```typescript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe('TokenService', () => {
  describe('createAccessToken', () => {
    it('should return a signed JWT with correct claims when given valid input', async () => {
      // Arrange
      const input = { userId: 'user-123', tenantId: 'tenant-456', scopes: ['read'] };
      // Act
      const token = await tokenService.createAccessToken(input);
      // Assert
      expect(token).toBeDefined();
      const decoded = await verifyToken(token);
      expect(decoded.sub).toBe('user-123');
      expect(decoded.tenant_id).toBe('tenant-456');
    });

    it('should throw AuthenticationError when signing key is missing', async () => {
      // ...
    });
  });
});
```

### 6.6 Running Tests

```bash
# All tests
pnpm test

# Unit tests only
pnpm test:unit

# Integration tests (requires Docker)
pnpm test:integration

# Coverage report
pnpm test:coverage

# Single package
pnpm --filter @bastion/auth-core test

# Watch mode (development)
pnpm test:watch
```

---

## 7. Security Standards

### 7.1 Secrets Handling

- All secrets loaded from environment variables via validated config module.
- Use `@bastion/auth-core/crypto` for all cryptographic operations.
- **NEVER** log: passwords, tokens, API keys, private keys, session IDs, PII.
- **ALWAYS** log: user IDs, tenant IDs, action names, IP addresses (hashed if GDPR applies), timestamps, outcomes (success/failure).
- Secrets in tests use deterministic test values, never real credentials.

### 7.2 Input Validation

- ALL external input validated with **Zod** schemas BEFORE processing.
- Schemas defined in `@bastion/auth-types`.
- Fastify uses `@fastify/type-provider-zod` for automatic request validation.
- Fail closed: invalid input = 400 with generic error (no input echo).

### 7.3 SQL Injection Prevention

- Drizzle ORM parameterizes all queries automatically.
- Raw SQL is ONLY allowed in migration files.
- If raw SQL is ever needed elsewhere, it MUST use `sql` tagged template from drizzle-orm and pass through code review with `// SECURITY: ` comment explaining why.

### 7.4 Token Security Defaults

```typescript
const TOKEN_DEFAULTS = {
  accessToken: {
    algorithm: 'ES256' as const, // ECDSA P-256
    expiresIn: '15m', // Short-lived
    audience: 'bastion-api',
  },
  refreshToken: {
    length: 64, // Crypto-random bytes
    expiresIn: '7d', // 7 days for mobile, 24h for web
    rotationEnabled: true, // New refresh token on each use
    reuseDetection: true, // Revoke family on reuse
  },
  idToken: {
    algorithm: 'ES256' as const,
    expiresIn: '1h',
  },
} as const;
```

### 7.5 Cookie Security Defaults

```typescript
const COOKIE_DEFAULTS = {
  httpOnly: true,
  secure: true, // Always; dev uses HTTPS via mkcert
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 60 * 60 * 24, // 24 hours
  // domain set per-environment
} as const;
```

---

## 8. Documentation Expectations

### 8.1 Package-Level README

Every package in `packages/` MUST have a `README.md` containing:

1. **Purpose** — One paragraph explaining what this package does.
2. **API** — Exported functions/classes with type signatures.
3. **Usage** — Code example showing typical usage.
4. **Configuration** — Environment variables or config this package requires.
5. **Testing** — How to run this package's tests.
6. **Architecture Decisions** — Any non-obvious design choices with rationale.

### 8.2 Code Comments

- JSDoc on all exported functions.
- `// WHY: ` comments for non-obvious business logic.
- `// SECURITY: ` comments for security-sensitive decisions.
- `// PERF: ` comments for performance-sensitive choices.
- `// TODO(issue-123): ` for tracked future work only.
- No commented-out code. Ever. Use git history.

### 8.3 ADR (Architecture Decision Records)

Major decisions documented in `docs/adr/NNNN-title.md`:

- `0001-use-logto-as-idp.md` _(superseded by 0008)_
- `0002-openfga-for-authorization.md`
- `0003-valkey-over-redis.md`
- `0004-jwt-over-paseto.md`
- `0005-drizzle-over-prisma.md`
- `0006-bff-pattern-for-spa.md`
- `0007-social-sign-in-via-logto.md` _(superseded by 0008)_
- `0008-arctic-replaces-logto-for-social-sign-in.md`

---

## 9. Git Workflow

### 9.1 Branch Naming

```
feat/TASK-{number}-{short-description}     # New features
fix/TASK-{number}-{short-description}       # Bug fixes
refactor/TASK-{number}-{description}        # Refactoring
test/TASK-{number}-{description}            # Test additions
docs/TASK-{number}-{description}            # Documentation
ci/TASK-{number}-{description}              # CI/CD changes
```

### 9.2 Commit Messages

Follow **Conventional Commits**:

```
feat(auth-core): add refresh token rotation with reuse detection
fix(auth-server): prevent session fixation on re-authentication
test(auth-db): add integration tests for RLS tenant isolation
docs(auth-types): document all Zod schemas with examples
chore(deps): update jose to 6.x
```

### 9.3 PR Requirements

Every PR must:

1. Have a title matching Conventional Commits format.
2. Reference the PromptBook step number: `Implements PromptBook Step 4A`.
3. Include a description with: what changed, why, how to test.
4. Pass CI (tests + lint + typecheck + coverage gate).
5. Have no `console.log` statements (use Pino logger instead).
6. Have no `any` types.
7. Have no `TODO` without an issue number.

---

## 10. Local Development Setup

### 10.1 Prerequisites

```bash
node --version    # >= 22.0.0
pnpm --version    # >= 9.0.0
docker --version  # >= 24.0.0
```

### 10.2 First-Time Setup

```bash
# Clone and install
git clone <repo-url> && cd bastion
pnpm install

# Start infrastructure
docker compose -f docker/docker-compose.yml up -d

# Run migrations
pnpm --filter @bastion/auth-db migrate

# Seed development data
pnpm --filter @bastion/auth-db seed

# Generate types from OpenAPI spec
pnpm --filter @bastion/openapi-spec generate

# Verify everything works
pnpm typecheck
pnpm lint
pnpm test
```

### 10.3 Development Commands

```bash
pnpm dev                    # Start all apps in dev mode
pnpm build                  # Build all packages
pnpm typecheck              # TypeScript compilation check
pnpm lint                   # ESLint
pnpm lint:fix               # ESLint with auto-fix
pnpm format                 # Prettier
pnpm test                   # All tests
pnpm test:unit              # Unit tests only
pnpm test:integration       # Integration tests (Docker required)
pnpm test:coverage          # Coverage report
pnpm db:migrate             # Run pending migrations
pnpm db:generate            # Generate migration from schema changes
pnpm db:studio              # Open Drizzle Studio
pnpm openapi:generate       # Regenerate types from spec
pnpm openapi:validate       # Validate OpenAPI spec
```

---

## 11. Definition of Done

A feature is DONE when ALL of the following are true:

- [ ] Code is written in TypeScript strict mode with zero `any` types.
- [ ] Unit tests cover all logic branches (target: 99%+).
- [ ] Integration tests cover the happy path and all error paths.
- [ ] Security tests exist for auth-sensitive flows.
- [ ] All tests pass (`pnpm test` exits 0).
- [ ] Coverage meets or exceeds thresholds (`pnpm test:coverage`).
- [ ] Linting passes (`pnpm lint` exits 0).
- [ ] Type checking passes (`pnpm typecheck` exits 0).
- [ ] JSDoc exists on all exported functions.
- [ ] Package README is updated if the public API changed.
- [ ] OpenAPI spec is updated if routes changed.
- [ ] Pino structured logging is used for all operations.
- [ ] No secrets in code, logs, or test fixtures.
- [ ] Error responses use `BastionError` hierarchy.
- [ ] Input is validated with Zod schemas.
- [ ] The feature can be demonstrated working end-to-end locally.
- [ ] Handoff note is written for the next agent.

---

## 12. Environment Variables Reference

All env vars are validated at startup by `@bastion/auth-server/src/config/`. Missing required vars cause immediate process exit with a clear error message.

```bash
# Database
DATABASE_URL=postgresql://bastion:bastion@localhost:5432/bastion
DATABASE_POOL_MIN=2
DATABASE_POOL_MAX=10

# Valkey (Session Store + Event Bus)
VALKEY_URL=redis://localhost:6379
VALKEY_KEY_PREFIX=bastion:

# OpenFGA
OPENFGA_API_URL=http://localhost:8080
OPENFGA_STORE_ID=<from-openfga-setup>

# Token Configuration
JWT_SIGNING_ALGORITHM=ES256
JWT_ACCESS_TOKEN_TTL=900
JWT_REFRESH_TOKEN_TTL=604800
JWT_ISSUER=https://auth.example.com

# Server
PORT=3000
HOST=0.0.0.0
NODE_ENV=development
LOG_LEVEL=debug
CORS_ORIGINS=http://localhost:3000

# Observability
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
OTEL_SERVICE_NAME=bastion-auth

# Google OAuth (Social Sign-In via Arctic)
GOOGLE_CLIENT_ID=<google-oauth-client-id>
GOOGLE_CLIENT_SECRET=<google-oauth-client-secret>

# Secrets Management
INFISICAL_TOKEN=<optional-for-local>
```

---

## 13. Dependency Management

### 13.1 Approved Dependencies

Only use dependencies from this approved list. Any addition requires justification.

**Runtime:**

- `fastify` + `@fastify/cors` + `@fastify/cookie` + `@fastify/rate-limit` + `@fastify/helmet`
- `drizzle-orm` + `pg` (node-postgres)
- `ioredis`
- `jose`
- `arctic` (Arctic — direct OAuth provider integration)
- `@simplewebauthn/server` + `@simplewebauthn/browser`
- `@openfga/sdk`
- `zod`
- `argon2`
- `pino` + `pino-pretty` (dev only)
- `@opentelemetry/*` (SDK, auto-instrumentations, exporters)
- `otpauth` (TOTP generation/verification)
- `rate-limiter-flexible`
- `nanoid` (ID generation)
- `ms` (time string parsing)
- `dotenv` (local dev only)

**Development:**

- `vitest` + `@vitest/coverage-v8`
- `supertest` + `@types/supertest`
- `testcontainers`
- `msw`
- `typescript`
- `eslint` + `@typescript-eslint/*`
- `prettier`
- `tsx` (development runner)
- `drizzle-kit`
- `openapi-typescript` + `openapi-typescript-helpers`
- `@redocly/cli` (OpenAPI validation)
- `concurrently`

### 13.2 Forbidden Dependencies

- `express` (use Fastify)
- `jsonwebtoken` (use `jose`)
- `passport` (abandoned; use Arctic for direct OAuth integration)
- `mongoose` / `typeorm` / `sequelize` / `prisma` (use Drizzle)
- `redis` (use `ioredis` for Valkey compatibility)
- `moment` / `dayjs` (use native `Temporal` or plain `Date`)
- `lodash` (use native JS methods)
- `axios` (use native `fetch` or `undici`)
- `openid-client` (replaced by `arctic` for social sign-in)

---

## 14. Performance Budgets

| Metric             | Target                        | Alert Threshold |
| ------------------ | ----------------------------- | --------------- |
| Token verification | < 5ms p99                     | > 10ms          |
| Login (password)   | < 500ms p99 (includes Argon2) | > 1000ms        |
| Permission check   | < 10ms p99 (OpenFGA)          | > 50ms          |
| Session lookup     | < 2ms p99 (Valkey)            | > 5ms           |
| API cold start     | < 3s                          | > 5s            |
| Docker image size  | < 200MB                       | > 300MB         |

---

_End of AGENTS.md — This file is versioned. Update it as architecture evolves._

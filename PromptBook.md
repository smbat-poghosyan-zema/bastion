# PromptBook.md — Bastion AuthN/AuthZ Platform Build Sequence

> **How to use this document:**
> Execute each numbered step in order. Steps marked `[PARALLEL-X]` within
> the same number can run simultaneously. After parallel steps, always
> execute the `[MERGE]` sub-step before proceeding to the next number.
>
> Every prompt is self-contained: it states its goal, inputs, outputs,
> validation, and done criteria. Hand the prompt text directly to an AI agent.
>
> **Pre-requisite:** The agent has read `AGENTS.md` in full before starting.

---

## Step 0: Project Initialization and Monorepo Scaffold

**Goal:** Create the Bastion monorepo with Turborepo, all package stubs, tooling configs, Docker infrastructure, and a passing CI-ready test pipeline.

**Inputs:** AGENTS.md (Sections 4, 5, 12, 13)

**Prompt:**

```
Read AGENTS.md fully. You are the Scaffold Agent.

Create a new monorepo called "bastion" using Turborepo with pnpm workspaces.

1. ROOT CONFIGURATION:
   - package.json with workspaces: ["apps/*", "packages/*"]
   - turbo.json pipeline: build, test, test:unit, test:integration, test:coverage, lint, typecheck, dev
   - tsconfig.base.json EXACTLY as AGENTS.md Section 5.1
   - .eslintrc.cjs: @typescript-eslint, import order (per 5.3), no-console (error), no-explicit-any (error)
   - .prettierrc: singleQuote: true, trailingComma: "all", printWidth: 100, semi: true
   - vitest.workspace.ts discovering all packages/apps
   - .gitignore: node_modules, dist, coverage, .env*, .turbo, *.tsbuildinfo
   - .env.example with ALL variables from AGENTS.md Section 12
   - .npmrc: auto-install-peers=true, strict-peer-dependencies=false

2. PACKAGE STUBS (each: package.json, tsconfig.json, src/index.ts, README.md, vitest.config.ts):
   packages/auth-types (@bastion/auth-types), packages/auth-core (@bastion/auth-core → depends auth-types),
   packages/auth-db (@bastion/auth-db → auth-types), packages/auth-authz (@bastion/auth-authz → auth-types),
   packages/auth-events (@bastion/auth-events → auth-types), packages/auth-observability,
   packages/auth-sdk (@bastion/auth-sdk → auth-types), packages/openapi-spec

3. APP STUBS: apps/auth-server (Fastify, depends on core/db/authz/events/observability/types), apps/admin-api (same)

4. Each package.json: "type":"module", scripts: build/test/test:unit/test:coverage/lint/typecheck.
   Each vitest.config.ts: coverage thresholds statements:95, branches:93, functions:95, lines:95.
   Trivial test in each: tests/unit/index.test.ts asserting true.

5. DOCKER — docker/docker-compose.yml:
   postgres:17-alpine (5432, user/pass/db: bastion, healthcheck: pg_isready)
   valkey/valkey:8-alpine (6379, healthcheck: valkey-cli ping)
   openfga/openfga:latest (8080, postgres backend)
   logto (svhd/logto:latest, 3001/3002, postgres backend)
   docker/docker-compose.test.yml: isolated test DBs, ephemeral volumes.
   docker/Dockerfile: multi-stage Node 22 alpine build.

6. ROOT SCRIPTS: dev, build, test, test:unit, test:integration, test:coverage, lint, lint:fix,
   format, typecheck, docker:up, docker:down, docker:test-up, docker:test-down

7. scripts/setup.sh: docker up, pnpm install, wait PG healthy, print success.

8. docs/adr/TEMPLATE.md, root README.md with project overview + architecture diagram.
```

**Expected Outputs:** Complete monorepo structure per AGENTS.md Section 4, all configs, Docker files, trivial passing tests.

**Validation:**

```bash
pnpm install && pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
```

**Done Criteria:** All 6 commands exit 0. Docker compose validates. Every package has README.md.

---

## Step 1: Shared Types and Error Hierarchy

**Goal:** Build @bastion/auth-types — all Zod schemas, TypeScript types, BastionError hierarchy, Result utilities.

**Inputs:** Step 0 monorepo. AGENTS.md 5.4, 7.4, 7.5.

**Prompt:**

```
Read AGENTS.md. You are the Core Agent on @bastion/auth-types.

1. ERROR HIERARCHY — src/errors/: BastionError base (per AGENTS.md 5.4, with toJSON excluding
   stack in production). Subclasses: AuthenticationError(401), AuthorizationError(403),
   ValidationError(400, with details field), RateLimitError(429, retryAfter field),
   TenantError(400), NotFoundError(404), ConflictError(409), InternalError(500, isOperational:false).
   Tests: instanceof, name, code, statusCode, isOperational, context serialization, toJSON.

2. RESULT TYPE — src/result.ts: Result<T,E>, ok(), err(), isOk(), isErr(), unwrap(), unwrapOr(),
   mapResult(), flatMapResult(). Tests: 100% branch coverage.

3. MODEL SCHEMAS — src/models/ (each exports schema, createSchema, updateSchema, inferred type):
   user.ts (id/email/emailVerified/displayName/avatarUrl/status/tenantId/metadata/timestamps),
   tenant.ts (id/name/slug/plan/settings with features record/timestamps),
   session.ts (id/userId/tenantId/ipAddress/userAgent/expiresAt/createdAt/lastActiveAt),
   refresh-token.ts (id/userId/tenantId/clientId/familyId/tokenHash/expiresAt/rotatedAt/revokedAt/revokeReason/createdAt),
   auth-code.ts (id/clientId/userId/redirectUri/scopes/codeChallenge/codeChallengeMethod/expiresAt/consumedAt/createdAt),
   client-app.ts (id/clientSecret?/name/type[web|spa|mobile|service]/redirectUris/allowedScopes/tenantId/settings{refreshTokenEnabled,refreshTokenTTL,accessTokenTTL,dpopRequired,mfaRequired,allowedGrantTypes}/timestamps),
   credential.ts (id/userId/type[password|webauthn|totp|backup_codes]/data:record/createdAt/lastUsedAt),
   role.ts (id/tenantId/name/description/isSystem/createdAt),
   permission.ts (id/name/description/resource/action[read|write|delete|manage]),
   audit-log.ts (id/tenantId/userId?/action/resource/resourceId?/outcome[success|failure]/metadata/ipAddress/userAgent/timestamp).
   Tests: valid passes, missing required fails, invalid format fails, defaults applied.

4. API SCHEMAS — src/api/: auth-requests.ts (signIn, signUp, refreshToken, revokeToken, logout, authorize),
   auth-responses.ts (tokenResponse, userInfoResponse, errorResponse),
   admin-requests.ts (createUser, updateUser, createTenant, createClient, assignRole),
   admin-responses.ts (paginatedResponse<T>, singleItemResponse<T>),
   common.ts (pagination, sort, idParam, tenantHeader).

5. EVENT SCHEMAS — src/events/: auth-events.ts (user.signed_in/up/out, token.refreshed/revoked,
   mfa.enrolled/verified, password.changed/reset_requested/reset_completed, email.verification_sent/verified),
   admin-events.ts (user/tenant/role/client CRUD events). Discriminated union.

6. CONSTANTS — src/constants.ts: TOKEN_DEFAULTS, COOKIE_DEFAULTS (per AGENTS.md 7.4/7.5),
   MAX_LOGIN_ATTEMPTS=5, LOGIN_LOCKOUT_DURATION_MS=900000, PASSWORD_MIN_LENGTH=12,
   PASSWORD_MAX_LENGTH=128, TOTP_ISSUER='Bastion', SESSION_COOKIE_NAME='bastion_sid',
   CSRF_HEADER_NAME='x-bastion-csrf', API_VERSION='v1'.

7. BARREL — src/index.ts re-exporting everything.

Target: 99%+ coverage.
```

**Expected Outputs:** src/errors/ (9 classes), src/models/ (10 schemas), src/api/ (5 files), src/events/ (2 files), constants, result, barrel. Full tests.

**Validation:**

```bash
pnpm --filter @bastion/auth-types test:coverage  # 99%+
pnpm --filter @bastion/auth-types typecheck && pnpm --filter @bastion/auth-types lint && pnpm build
```

**Done Criteria:** Every schema rejects invalid input. Every error serializes correctly. All downstream packages import without error.

---

## Step 2: Database Schema, Migrations, and Query Builders

**Goal:** Build @bastion/auth-db — Drizzle schema, SQL migrations with RLS, connection factory, tenant context, query builders, seed data.

**Inputs:** Step 1 (@bastion/auth-types), AGENTS.md 7.3.

**Prompt:**

```
Read AGENTS.md. You are the DB Agent on @bastion/auth-db.

1. CONNECTION — src/connection.ts: createDatabase(config) → Drizzle instance with pg Pool.
   healthCheck() → SELECT 1. disconnect() → pool.end(). setTenantContext(client, tenantId) →
   SET LOCAL app.tenant_id = $1 (parameterized, NEVER string interpolation).

2. SCHEMA — src/schema/ (pgTable from drizzle-orm/pg-core):
   _shared.ts: timestamps() helper, tenantRef() helper.
   tenants.ts, users.ts (composite unique tenant_id+email), credentials.ts (jsonb data),
   sessions.ts, refresh-tokens.ts (unique token_hash, index family_id),
   auth-codes.ts, client-apps.ts (jsonb settings), roles.ts, permissions.ts,
   role-permissions.ts (join), user-roles.ts (join), audit-logs.ts (append-only, month index).
   All tenant-scoped tables have tenant_id index.

3. MIGRATIONS — drizzle/migrations/:
   0001_initial_schema.sql (all CREATE TABLE/INDEX/FK),
   0002_enable_rls.sql (ENABLE/FORCE RLS + tenant_isolation policies on all tenant-scoped tables,
   using current_setting('app.tenant_id', true). Create bastion_admin BYPASSRLS role.),
   0003_performance_indexes.sql (covering indexes for common queries).

4. TENANT CONTEXT — src/tenant-context.ts:
   withTenantContext<T>(db, tenantId, fn: (tx) => Promise<T>): wraps fn in transaction with SET LOCAL.
   Integration tests: two tenants, RLS isolates data, missing context blocks access.

5. QUERY BUILDERS — src/queries/: tenant-queries.ts, user-queries.ts, session-queries.ts,
   refresh-token-queries.ts, client-app-queries.ts, audit-log-queries.ts, credential-queries.ts,
   role-queries.ts. All accept db/tx as first arg for composability.

6. SEEDS — src/seeds/dev-seed.ts: default tenant (slug:'dev'), admin user (admin@bastion.local),
   test client apps (web spa, mobile, service), roles (admin/member/viewer), permissions, assignments.

7. drizzle.config.ts, barrel export, README.md.

Unit tests for query builders (mock Drizzle). Integration tests (testcontainers PG 17):
RLS isolation, migration apply, seed creation, audit append-only.
Target: 95%+ overall.
```

**Expected Outputs:** src/schema/ (13 files), src/queries/ (8 files), connection, tenant-context, seeds, migrations (3 SQL), config, tests.

**Validation:**

```bash
pnpm docker:test-up
pnpm --filter @bastion/auth-db test:coverage  # 95%+
pnpm --filter @bastion/auth-db typecheck && pnpm --filter @bastion/auth-db lint && pnpm build
```

**Done Criteria:** Migrations apply to fresh PG 17. RLS tests prove isolation. withTenantContext prevents cross-tenant access. Seed creates working dev env.

---

## Step 3: Parallel Core Packages

**Execute 3A, 3B, 3C, 3D in parallel. Then run 3-MERGE.**

---

### Step 3A [PARALLEL-A]: Auth Core — Token Management

**Goal:** Build JWT/DPoP token creation, verification, refresh rotation in @bastion/auth-core/src/tokens/.

**Inputs:** Step 1 (@bastion/auth-types — token schemas, constants, Result type)

**Prompt:**

```
Read AGENTS.md. You are the Core Agent building @bastion/auth-core token subsystem using jose v6.x.
All functions return Result<T, BastionError> for expected failures.

1. src/tokens/signing-keys.ts:
   generateES256KeyPair() → { privateKey, publicKey, kid: nanoid(12) }
   exportPublicJWK(publicKey, kid) → JWK with kid/kty/crv/x/y/use:'sig'/alg:'ES256'
   buildJWKS(keys) → { keys: JWK[] }
   serializeKeyPair(pair, masterKey) → AES-256-GCM encrypted string
   deserializeKeyPair(encrypted, masterKey) → KeyPair
   Tests: valid keys, JWKS RFC 7517 compliant, serialize round-trip, wrong key fails.

2. src/tokens/access-token.ts:
   createAccessToken(params:{sub,tenantId,scopes,clientId,jti?,dpopThumbprint?}, signingKey, config) → JWT string
   Claims: iss,sub,aud(array),exp,iat,jti,tenant_id,scope(space-sep),client_id,cnf.jkt(if DPoP). ES256.
   verifyAccessToken(token, jwks, config:{issuer,audience}) → Result<AccessTokenPayload, AuthenticationError>
   Tests: round-trip, expired→error, wrong issuer→error, wrong aud→error, tampered→error, DPoP binding.

3. src/tokens/refresh-token.ts:
   generateRefreshToken() → 64 crypto-random bytes base64url
   hashRefreshToken(token) → SHA-256 hex
   createRefreshTokenFamily() → nanoid
   validateRefreshTokenReuse(stored:{familyId,revokedAt}, incoming:{familyId}) → Result
   Tests: 64 bytes, deterministic hash, reuse detection.

4. src/tokens/dpop.ts (per RFC 9449):
   createDPoPProof({privateKey, method, url, accessToken?, nonce?}) → JWT with typ:'dpop+jwt', jwk in header
   Claims: jti, htm, htu, iat, ath (base64url SHA-256 of AT if provided), nonce.
   verifyDPoPProof(proof, {method, url, accessTokenHash?, allowedAge?}) → Result<{thumbprint, jti, iat}>
   Validate: typ, jwk header, jti, htm/htu match, iat within allowedAge(300s), ath match.
   Tests per RFC 9449 §4.3: every validation step tested, replay fails, method mismatch fails.

5. src/tokens/id-token.ts:
   createIdToken({sub,email,emailVerified,name?,picture?,nonce?,authTime,accessToken?,clientId}, signingKey, config) → JWT
   at_hash = left 128 bits of SHA-256 of access token, base64url (OIDC Core §3.3.2.11).
   verifyIdToken(token, jwks, config) → Result<IdTokenPayload>
   Tests: at_hash correctness, nonce inclusion, round-trip.

6. src/tokens/token-service.ts:
   createTokenService(deps:{keyManager,config,logger}) → TokenService
   Methods: issueTokenSet(params)→{accessToken,refreshToken,idToken?,expiresIn}, verifyAccess(token), getJWKS()

7. Barrel: src/tokens/index.ts. Target: 99%+. No mocked crypto — real jose operations.
```

**Expected Outputs:** 6 source files in src/tokens/, matching tests. 99%+ coverage.

**Validation:** `pnpm --filter @bastion/auth-core test -- tests/unit/tokens/ && pnpm --filter @bastion/auth-core typecheck`

---

### Step 3B [PARALLEL-B]: Auth Core — Passwords and MFA

**Goal:** Build Argon2id hashing, breach detection, password policy, TOTP, WebAuthn, backup codes.

**Inputs:** Step 1 (@bastion/auth-types)

**Prompt:**

```
Read AGENTS.md. You are the Core Agent building password+MFA in @bastion/auth-core.

1. src/passwords/hasher.ts: hashPassword (Argon2id: m=65536,t=3,p=1), verifyPassword, needsRehash.
   Tests: round-trip, wrong password fails, non-deterministic hash, needsRehash detects weaker params.

2. src/passwords/breach-check.ts: isPasswordBreached(password) → HIBP k-anonymity API (SHA-1 prefix 5 chars).
   Tests (msw mock): breached→true, unknown→false, API error→false+log warning, only 5 chars sent.

3. src/passwords/policy.ts: validatePasswordPolicy(password, config?) → Result<void, ValidationError>
   Checks: min(12)/max(128) length, not all whitespace, not in common passwords list (top 10k embedded JSON).
   Tests: each rule individually, multiple violations returned.

4. src/passwords/index.ts: createPasswordService factory.

5. src/mfa/totp.ts: generateTOTPSecret({issuer,accountName})→{secret,uri,qrDataUrl}, verifyTOTP(secret,code,window?).
   Tests: base32 secret, valid URI, correct code passes, expired fails.

6. src/mfa/webauthn.ts: Thin typed wrappers around @simplewebauthn/server — generateRegistrationOptions,
   verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse.
   Errors wrapped in AuthenticationError. Tests: options structure, error wrapping.

7. src/mfa/backup-codes.ts: generateBackupCodes(count=10)→{plaintext,hashes(SHA-256)},
   verifyBackupCode(code,hashes)→{valid,index}. Tests: count, format, round-trip, single-use.

8. src/mfa/index.ts: createMFAService factory. Target: 99%+. Mock only HTTP (HIBP).
```

**Expected Outputs:** src/passwords/ (4 files + data/common-passwords.json), src/mfa/ (4 files), tests.

**Validation:** `pnpm --filter @bastion/auth-core test -- tests/unit/passwords/ tests/unit/mfa/`

---

### Step 3C [PARALLEL-C]: Auth Core — Sessions and Crypto

**Goal:** Build Valkey-backed session store, cookie signing, key manager, crypto utilities.

**Inputs:** Step 1 (@bastion/auth-types)

**Prompt:**

```
Read AGENTS.md. You are the Core Agent building sessions+crypto in @bastion/auth-core.

1. src/sessions/session-store.ts:
   createSessionStore({valkey, config:{ttlSeconds,keyPrefix,maxPerUser}, logger}) → SessionStore
   create({userId,tenantId,ipAddress?,userAgent?}): Store in Valkey hash + user sessions set (SADD). Enforce maxPerUser.
   get(sessionId), refresh(sessionId) (sliding window TTL reset), destroy(sessionId) (DEL + SREM),
   destroyAllForUser(userId), listForUser(userId).
   Tests (mock ioredis): CRUD round-trip, expired→null, maxPerUser evicts oldest, destroyAll cleans up.

2. src/sessions/session-cookie.ts:
   signSessionId(sessionId, secret) → "sessionId.base64url(HMAC-SHA256)"
   parseSignedSessionId(cookie, secret) → sessionId|null (timing-safe verify)
   getSessionCookieOptions(config) → options per AGENTS.md 7.5.
   Tests: sign/parse round-trip, tampered→null, missing dot→null.

3. src/crypto/key-manager.ts:
   createKeyManager({valkey, masterKey, config, logger}) → KeyManager
   initialize(): Load from Valkey or generate new ES256 pair. Keys encrypted with AES-256-GCM, master key via HKDF.
   getCurrentSigningKey(), getPublicJWKS() (current+previous), rotate() (new→current→previous→discard).
   Tests: init creates/loads keys, rotate maintains 2 keys, JWKS format, wrong master key fails.

4. src/crypto/random.ts:
   generateId(len=21) nanoid, generateSecret(bytes=48) base64url, generateNumericCode(len=6) rejection sampling,
   timingSafeCompare(a,b) with length normalization.
   Tests: uniqueness, entropy, digits only, timing-safe equal/unequal/different-length.

5. Barrel exports. Target: 99%+.
```

**Expected Outputs:** src/sessions/ (3 files), src/crypto/ (3 files), tests.

**Validation:** `pnpm --filter @bastion/auth-core test -- tests/unit/sessions/ tests/unit/crypto/`

---

### Step 3D [PARALLEL-D]: Authorization — OpenFGA Model and Client

**Goal:** Build @bastion/auth-authz with OpenFGA model, typed client wrapper, permission middleware.

**Inputs:** Step 1, OpenFGA docs (https://openfga.dev/docs)

**Prompt:**

```
Read AGENTS.md. You are the AuthZ Agent on @bastion/auth-authz.

1. src/models/authorization-model.json — OpenFGA model:
   type user (Bastion user)
   type organization: relations owner/admin/member/viewer with inheritance chain
   type application: relations owner/editor/viewer, parent org, org role inheritance
   type api_resource: relations can_manage/can_delete/can_write/can_read with hierarchy

2. src/client/openfga-client.ts:
   createAuthzClient({apiUrl, storeId, modelId?, logger}) using @openfga/sdk.
   Methods: check({userId,relation,objectType,objectId,context?})→boolean,
   batchCheck(checks[])→Map<string,boolean>, listObjects({userId,relation,objectType})→string[],
   listRelations({userId,objectType,objectId,relations[]})→string[],
   writeTuple/deleteTuple({userId,relation,objectType,objectId}),
   writeModel(model)→modelId, initializeStore(name)→{storeId,modelId}.
   Every check logged. Errors wrapped in AuthorizationError.
   Tests (mock SDK): check true/false, batchCheck, write/delete, error wrapping, logging.

3. src/middleware/permission-middleware.ts:
   requirePermission({relation, objectType, objectIdParam?}) → Fastify preHandler.
   Extract userId from req.user.sub, build object from route params, call authzClient.check, 403 on false.
   requireAnyPermission(checks[]), requireAllPermissions(checks[]).
   Tests: correct params passed, 403 on denied, pass on allowed, userId extraction.

4. src/models/model-loader.ts: loadAuthorizationModel()→object, validateModel()→Result.

5. Barrel, README. Target: 99%+.
```

**Expected Outputs:** authorization-model.json, openfga-client.ts, permission-middleware.ts, model-loader.ts, tests.

**Validation:** `pnpm --filter @bastion/auth-authz test:coverage && pnpm --filter @bastion/auth-authz typecheck`

---

### Step 3-MERGE [MERGE]: Reconcile Parallel Core Packages

**Goal:** Integrate all parallel outputs, create barrel exports, run full test suite.

**Prompt:**

```
Read AGENTS.md. You are the Merge Agent.

1. Verify @bastion/auth-core has: src/tokens/ (3A), src/passwords/ + src/mfa/ (3B),
   src/sessions/ + src/crypto/ (3C). Resolve any file conflicts.
2. Create @bastion/auth-core/src/index.ts barrel exporting all modules.
3. Verify @bastion/auth-authz builds alongside auth-core.
4. Create @bastion/auth-core/README.md documenting all factories.
5. Run: pnpm test && pnpm typecheck && pnpm lint && pnpm test:coverage && pnpm build
6. FIX ANY FAILURES — zero tolerance.
7. Report total test count, pass rate, coverage per package.
```

**Validation:** `pnpm test && pnpm typecheck && pnpm lint && pnpm build` — all exit 0.

**Done Criteria:** Zero failures. auth-core exports all modules. auth-authz builds. Coverage meets thresholds.

---

## Step 4: Parallel — Observability and Event Bus

**Execute 4A and 4B in parallel. Then 4-MERGE.**

---

### Step 4A [PARALLEL-A]: Observability Package

**Goal:** Build @bastion/auth-observability — Pino logging, OpenTelemetry, metrics, request context, audit logger.

**Inputs:** Steps 0-3 outputs, AGENTS.md 7.1.

**Prompt:**

```
Read AGENTS.md. Ops Agent building @bastion/auth-observability.

1. src/logger.ts: createLogger({level,serviceName,version,environment}) → Pino with JSON format,
   redaction paths: [password,token,secret,authorization,cookie,refreshToken,accessToken,*.password,*.token,*.secret,*.clientSecret].
   Child logger support. pino-pretty in dev. Tests: child fields, redaction, level filtering, valid JSON.

2. src/tracing.ts: initTracing({serviceName,otlpEndpoint?,environment}) → OTel NodeSDK with OTLP HTTP exporter,
   auto-instrumentation: HTTP/Fastify/pg/ioredis. getTracer(name), shutdownTracing().
   Tests: init without throw, getTracer returns tracer.

3. src/metrics.ts: createMetrics({serviceName}) → AuthMetrics object with OTel:
   Counters: authAttempts(tenant_id,method,status), tokenOperations(operation,status),
   sessionOperations(operation,status), permissionChecks(relation,object_type,result).
   Histograms: authLatency(tenant_id,method), httpRequestDuration(method,route,status_code).
   UpDownCounter: activeSessionsGauge(tenant_id). Tests: increment, record, labels set.

4. src/request-context.ts: createRequestContext(req) → {requestId,tenantId,userId,ipAddress,userAgent,startTime}.
   Fastify plugin attaching context + child logger per request. Tests: field extraction, ID generation.

5. src/audit.ts: createAuditLogger({logger,eventBus?}) → log(AuditLogEntry). Info for success, warn for failure.
   Tests: structured output, redaction.

6. Barrel, README. Target: 99%+.
```

**Validation:** `pnpm --filter @bastion/auth-observability test:coverage && pnpm --filter @bastion/auth-observability typecheck`

---

### Step 4B [PARALLEL-B]: Event Bus Package

**Goal:** Build @bastion/auth-events — Valkey Streams event publishing and consumption.

**Inputs:** Step 1 (event schemas).

**Prompt:**

```
Read AGENTS.md. Core Agent building @bastion/auth-events.

1. src/event-bus.ts: createEventBus({valkey, config:{streamPrefix,consumerGroup,consumerName,
   maxStreamLength,blockTimeMs}, logger}).
   publish(event) → XADD to {prefix}:{eventType}, MAXLEN ~ cap. Return entry ID.
   subscribe(eventTypes[], handler) → XGROUP CREATE, XREADGROUP BLOCK loop, deserialize+validate
   against auth-types schemas, call handler, XACK on success. On handler error: log, skip ack (retry).
   unsubscribe() → graceful stop. getStreamInfo(eventType) → XINFO STREAM.
   acknowledge(streamKey, messageId).

2. src/event-handler.ts: EventHandler type. createRetryHandler(handler, {maxRetries,backoffMs}) →
   exponential backoff wrapper. Tests: retries on failure, gives up after max, backoff increases.

3. src/event-schemas.ts: serializeEvent(event)→JSON, deserializeEvent(raw)→Result (validate schema).
   Tests: round-trip, invalid JSON→error, unknown type→error.

4. Barrel, README. Target: 99%+.
```

**Validation:** `pnpm --filter @bastion/auth-events test:coverage && pnpm --filter @bastion/auth-events typecheck`

---

### Step 4-MERGE [MERGE]: Reconcile Observability and Events

**Prompt:**

```
4A+4B complete. Verify both build/test. Ensure audit logger can optionally use event bus
(optional dep, not hard-coupled). Run pnpm test && pnpm typecheck && pnpm lint && pnpm build.
Fix any failures. Report test count + coverage.
```

---

## Step 5: OpenAPI Specification

**Goal:** Write complete OpenAPI 3.1 spec, generate TypeScript types.

**Inputs:** Steps 1-4 (all schemas/modules).

**Prompt:**

```
Read AGENTS.md. API Agent on @bastion/openapi-spec.

Create spec.yaml (OpenAPI 3.1.0):
servers: /api/v1.

PATHS by tag:
Authentication: POST /auth/authorize, POST /auth/token (authorization_code|refresh_token|client_credentials),
  POST /auth/revoke, GET /auth/userinfo, POST /auth/logout,
  GET /auth/.well-known/openid-configuration, GET /auth/.well-known/jwks.json
Sign In/Up: POST /auth/sign-in, POST /auth/sign-up, POST /auth/forgot-password,
  POST /auth/reset-password, POST /auth/verify-email
MFA: POST /mfa/totp/enroll, POST /mfa/totp/verify, POST /mfa/webauthn/register/options,
  POST /mfa/webauthn/register/verify, POST /mfa/webauthn/authenticate/options,
  POST /mfa/webauthn/authenticate/verify, POST /mfa/backup-codes/regenerate
Sessions: GET /sessions, DELETE /sessions/{sessionId}, DELETE /sessions
Admin Users: CRUD /admin/users, role assign/revoke
Admin Tenants: CRUD /admin/tenants
Admin Clients: CRUD /admin/clients
Admin Roles/Permissions: CRUD
Health: GET /health, GET /health/ready

Security schemes: bearerAuth, dpopAuth, cookieAuth, adminAuth.
Components/Schemas: map to auth-types. Headers: x-tenant-id, x-request-id.
Error responses: 400-500 mapped to BastionError hierarchy.
Every path has operationId.

Scripts: "generate": openapi-typescript spec.yaml -o generated/api-types.ts, "validate": redocly lint spec.yaml.
Tests: validate spec, verify schemas exist, verify operationIds, verify responses defined.
```

**Expected Outputs:** spec.yaml, generated/api-types.ts, validation tests.

**Validation:**

```bash
pnpm --filter @bastion/openapi-spec validate && pnpm --filter @bastion/openapi-spec generate && pnpm --filter @bastion/openapi-spec test
```

**Done Criteria:** Zero lint errors. Types compile. Every route has operationId + schemas.

---

## Step 6: Auth Server — Fastify Application Shell

**Goal:** Build apps/auth-server Fastify app with plugins, config, middleware, health checks, error handling.

**Inputs:** Steps 0-5.

**Prompt:**

```
Read AGENTS.md. API Agent building @bastion/auth-server shell (no auth routes yet).

1. src/config/index.ts: Zod-validated env config. Missing required → process.exit(1) listing ALL missing.
   Groups: database, valkey, logto, openfga, token, server, observability.

2. PLUGINS — src/plugins/:
   database.ts: creates DB from auth-db, decorates fastify with db + withTenantContext. onClose disconnect.
   valkey.ts: ioredis client, decorates fastify.valkey. onClose disconnect.
   session.ts: creates SessionStore from auth-core, decorates fastify.sessionStore.
   auth.ts: preHandler extracting bearer token OR session cookie, verifying JWT via keyManager.getPublicJWKS(),
     DPoP proof verification if present, attaches req.user. Exports requireAuth (401), requireScopes (403).
   tenant.ts: extract tenant from x-tenant-id header OR JWT tenant_id claim, validate exists (cache in Valkey 5min).
     Exports requireTenant (400 if missing).
   rate-limit.ts: @fastify/rate-limit global (100/min/IP) + auth endpoints (10/min/IP) +
     sign-in (5/15min per IP+email via rate-limiter-flexible with Valkey).
   security-headers.ts: @fastify/helmet (CSP, HSTS), @fastify/cors (configured origins, credentials:true,
     x-tenant-id and DPoP headers), @fastify/cookie.

3. MIDDLEWARE — src/middleware/:
   error-handler.ts: BastionError→JSON errorResponse, ZodError→ValidationError(400),
     unknown→InternalError(500, no details). Always x-request-id header.
   request-logger.ts: onRequest/onResponse hooks, Pino child logger, structured fields.

4. src/routes/health.ts: GET /health → {status:'ok',timestamp,uptime}.
   GET /health/ready → check DB+Valkey+OpenFGA, 200 or 503 with failing components.

5. src/server.ts: createApp() factory (for testing), start() for production.
   Register plugins in order: database→valkey→session→auth→tenant→rate-limit→security-headers→error-handler→request-logger→health.

Unit tests for all plugins/middleware. Integration tests for health via Supertest.
Target: 95%+.
```

**Expected Outputs:** config/, plugins/ (7), middleware/ (2), routes/health.ts, server.ts, tests.

**Validation:** `pnpm --filter @bastion/auth-server test:coverage && pnpm --filter @bastion/auth-server typecheck && pnpm build`

**Done Criteria:** createApp() starts. Health endpoints work. Error handler formats all types. Auth middleware verifies JWTs. Rate limiting configured.

---

## Step 7: Auth Routes — Core Authentication Flows

**Goal:** Implement all auth routes: sign-in, sign-up, token exchange, refresh, revoke, password reset, sessions, OIDC discovery.

**Inputs:** Steps 1-6.

**Prompt:**

```
Read AGENTS.md. API Agent building auth routes in @bastion/auth-server.

1. src/services/auth-service.ts:
   createAuthService(deps:{db,sessionStore,tokenService,passwordService,keyManager,eventBus,auditLogger,config,logger})

   signIn({email,password,tenantSlug,clientId,ipAddress,userAgent}):
     Resolve tenant → find user → check not suspended → verify password → check MFA →
     create session → issue tokens → publish user.signed_in → audit → return.
     On fail: increment Valkey counter, check lockout, audit failure.

   signUp({email,password,displayName?,tenantSlug,clientId}):
     Resolve tenant → validate password policy → check breach → check email unique →
     hash → create user+credential → session → tokens → publish user.signed_up → audit.

   exchangeAuthorizationCode({code,clientId,redirectUri,codeVerifier}):
     Find auth code → verify not expired/consumed → PKCE (SHA-256(verifier)==challenge) →
     verify client+redirect → mark consumed → issue tokens.

   refreshTokens({refreshToken,clientId,dpopProof?}):
     Hash → find → verify not expired/revoked → check client → reuse detection
     (revoked+same family=attack→revoke family, SECURITY audit) → revoke old →
     create new (same family) → issue access token → publish token.refreshed.

   revokeToken({token,tokenTypeHint?}): Always success per RFC 7009. Revoke + publish.

   logout({sessionId,userId}): Destroy session, revoke refresh tokens, publish user.signed_out.

   requestPasswordReset({email,tenantSlug}): Always success (no user existence leak).
     If exists: generate code, store Valkey 15min TTL, publish event.

   resetPassword({code,newPassword}): Verify code → validate policy → check breach →
     hash → update credential → destroy sessions → revoke tokens → publish → audit.

   verifyEmail({code}): Verify → update emailVerified → publish.

   Tests per method: happy path, invalid credentials, suspended account, lockout,
   policy violations, conflict, PKCE pass/fail, reuse detection, events published, audit logs.

2. src/routes/auth.ts: Fastify routes with Zod validation:
   POST /api/v1/auth/sign-in (no auth, rate-limited 5/15min)
   POST /api/v1/auth/sign-up (no auth, rate-limited)
   POST /api/v1/auth/token (body: grant_type + params)
   POST /api/v1/auth/revoke (bearer auth)
   GET /api/v1/auth/userinfo (bearer auth)
   POST /api/v1/auth/logout (cookie or bearer)
   POST /api/v1/auth/forgot-password, POST /auth/reset-password, POST /auth/verify-email
   GET /api/v1/auth/.well-known/openid-configuration (OIDC discovery doc)
   GET /api/v1/auth/.well-known/jwks.json

3. src/routes/sessions.ts:
   GET /api/v1/sessions (bearer auth), DELETE /sessions/:sessionId, DELETE /sessions (all except current)

Integration tests (Supertest + createApp): full sign-up→sign-in→refresh→revoke→logout flow,
password reset flow, session CRUD, OIDC discovery, JWKS, rate limiting.
Security tests: wrong password rejected, revoked token rejected, reuse triggers family revocation,
no password in response, no token in logs.
Target: 95%+.
```

**Expected Outputs:** auth-service.ts, routes/auth.ts, routes/sessions.ts, comprehensive tests.

**Validation:** `pnpm --filter @bastion/auth-server test:coverage && pnpm --filter @bastion/auth-server typecheck`

**Done Criteria:** Full auth lifecycle works e2e. Reuse detection proven. PKCE tested. Rate limiting works. No secrets in responses/logs.

---

## Step 8: MFA Routes

**Goal:** TOTP enrollment/verification, WebAuthn registration/authentication, backup codes, MFA-required sign-in flow.

**Inputs:** Steps 1-7.

**Prompt:**

```
Read AGENTS.md. API Agent adding MFA to @bastion/auth-server.

1. src/services/mfa-service.ts:
   enrollTOTP(userId) → generate secret, store pending in Valkey (5min TTL), return {secret,uri,qrDataUrl}.
   verifyTOTPEnrollment(userId, code) → verify against pending, create credential, return backup codes.
   enrollWebAuthn(userId, userName, rpId) → generate registration options, store challenge.
   verifyWebAuthnRegistration(userId, response) → verify, create credential.
   generateWebAuthnAuthOptions(userId) → auth options.
   verifyWebAuthnAuth(userId, response) → verify, update counter.
   verifyMFACode(userId, code, type) → dispatch to TOTP or backup code.
   regenerateBackupCodes(userId) → invalidate old, return new plaintext.

2. src/routes/mfa.ts (all require bearer auth):
   POST /api/v1/mfa/totp/enroll, POST /mfa/totp/verify
   POST /api/v1/mfa/webauthn/register/options, POST /mfa/webauthn/register/verify
   POST /api/v1/mfa/webauthn/authenticate/options, POST /mfa/webauthn/authenticate/verify
   POST /api/v1/mfa/backup-codes/regenerate

3. Update auth-service signIn: after password verify, check MFA credentials.
   If MFA required: return {mfaRequired:true, mfaToken} (short-lived, single-use).
   New route: POST /api/v1/auth/mfa/verify (body:{mfaToken,code,type}) → full tokens on success.

Tests: TOTP enrollment e2e, WebAuthn flow (mock SimpleWebAuthn), backup code generation+verification,
MFA sign-in flow (password→challenge→tokens), no double TOTP enrollment (409), invalid code rejected,
backup single-use. Target: 95%+.
```

**Expected Outputs:** mfa-service.ts, routes/mfa.ts, updated auth-service, tests.

**Validation:** `pnpm --filter @bastion/auth-server test:coverage && pnpm --filter @bastion/auth-server typecheck`

---

## Step 9: Admin API Routes

**Goal:** Admin management endpoints — CRUD for users, tenants, clients, roles, permissions, with OpenFGA authorization.

**Inputs:** Steps 1-8.

**Prompt:**

```
Read AGENTS.md. API Agent building admin routes in @bastion/auth-server.

1. src/services/admin-service.ts:
   createAdminService(deps:{db,authzClient,eventBus,auditLogger,logger})

   User management: listUsers(tenantId, pagination, filters), getUser(userId),
     createUser({email,password,displayName,tenantId}), updateUser(userId, data),
     suspendUser(userId), deleteUser(userId) (soft-delete), assignRole(userId,roleId),
     revokeRole(userId,roleId). Each publishes events and audit logs.
     assignRole also writes OpenFGA tuple. revokeRole deletes tuple.

   Tenant management: listTenants(pagination), getTenant(tenantId), createTenant(data),
     updateTenant(tenantId, data). createTenant also initializes OpenFGA store for tenant.

   Client management: listClients(tenantId, pagination), getClient(clientId),
     createClient(data) (generate clientId+secret for confidential, id only for public),
     updateClient(clientId, data), deleteClient(clientId).

   Role/Permission management: CRUD for roles within tenant, manage role-permission associations.

2. src/routes/admin.ts: All routes require bearer auth + requirePermission middleware.
   GET/POST /api/v1/admin/users, GET/PATCH/DELETE /admin/users/:userId
   POST /admin/users/:userId/roles, DELETE /admin/users/:userId/roles/:roleId
   GET/POST /api/v1/admin/tenants, GET/PATCH /admin/tenants/:tenantId
   GET/POST /api/v1/admin/clients, GET/PATCH/DELETE /admin/clients/:clientId
   CRUD /api/v1/admin/roles, /admin/permissions

   Use requirePermission({relation:'can_manage', objectType:'user'}) etc.
   Pagination via common.paginationSchema. Tenant scoping via requireTenant.

Tests: CRUD operations, pagination, permission checks (denied → 403, allowed → success),
tenant isolation (admin of tenant A cannot manage tenant B), events published, audit logs.
Role assignment writes OpenFGA tuple (verified). Target: 95%+.
```

**Expected Outputs:** admin-service.ts, routes/admin.ts, tests.

**Validation:** `pnpm --filter @bastion/auth-server test:coverage && pnpm --filter @bastion/auth-server typecheck`

---

## Step 10: CI Pipeline and Coverage Gates

**Goal:** Create GitHub Actions CI pipeline with test, lint, typecheck, and coverage enforcement.

**Inputs:** Steps 0-9 (all work to date).

**Prompt:**

```
Read AGENTS.md. You are the Ops Agent creating CI/CD.

1. .github/workflows/ci.yml:
   Triggers: push to main, pull_request.
   Jobs:
   a) lint-and-typecheck:
      - Checkout, setup Node 22, pnpm install (with cache), pnpm lint, pnpm typecheck
   b) test-unit:
      - Checkout, setup Node 22, pnpm install, pnpm test:unit
      - Upload coverage artifacts
   c) test-integration:
      - Checkout, setup Node 22, pnpm install
      - Start services: postgres:17, valkey:8, openfga (via service containers)
      - Run migrations
      - pnpm test:integration
      - Upload coverage artifacts
   d) coverage-gate (needs: test-unit, test-integration):
      - Download all coverage artifacts
      - Merge coverage reports
      - Assert: statements >= 95%, branches >= 93%, functions >= 95%, lines >= 95%
      - Fail if below thresholds
      - Post coverage summary as PR comment (if PR)

   Environment variables for test jobs from GitHub secrets.
   Concurrency: cancel-in-progress for same PR.

2. .github/workflows/release.yml:
   Triggers: push to main (after CI passes).
   Uses semantic-release or changesets for versioning.
   Builds Docker image, pushes to container registry (configurable).

3. Create scripts/merge-coverage.sh:
   Merges coverage JSON files from unit + integration into single report.
   Uses c8 or vitest's built-in merge capabilities.

4. Create .github/pull-request-template.md:
   Checklist matching AGENTS.md Definition of Done (Section 11).

Tests for CI: Create a test that verifies CI workflow YAML is valid (parse with js-yaml).
```

**Expected Outputs:** ci.yml, release.yml, merge-coverage.sh, PR template.

**Validation:**

```bash
# Validate workflow files
npx js-yaml .github/workflows/ci.yml > /dev/null
npx js-yaml .github/workflows/release.yml > /dev/null
# Run full validation locally
pnpm test && pnpm typecheck && pnpm lint && pnpm test:coverage
```

**Done Criteria:** CI workflow is syntactically valid. Coverage gate math is correct. PR template includes full DoD checklist.

---

## Step 11: Security Hardening and Security Tests

**Goal:** Add comprehensive security tests, CSRF protection, input sanitization, and security headers verification.

**Inputs:** Steps 1-10.

**Prompt:**

```
Read AGENTS.md. You are the Security Agent performing a hardening pass.

1. SECURITY TEST SUITE — apps/auth-server/tests/security/:

   a) injection-tests.ts:
      - SQL injection attempts in email field, tenant slug, search filters → all rejected by Zod
      - NoSQL injection patterns → rejected
      - XSS payloads in displayName, tenant name → sanitized or rejected
      - Path traversal in route params → rejected

   b) auth-bypass-tests.ts:
      - Request without Authorization header to protected route → 401
      - Request with expired JWT → 401
      - Request with JWT signed by wrong key → 401
      - Request with JWT for wrong audience → 401
      - Request with JWT for suspended user → 403
      - Request with tampered JWT payload → 401
      - Refresh token from different client → 401
      - Revoked refresh token → 401
      - Auth code replay (already consumed) → 400

   c) session-tests.ts:
      - Session fixation: sessionId changes after re-authentication
      - Session cookie attributes: httpOnly, secure, sameSite verified
      - Cross-tenant session access → blocked by RLS

   d) rate-limit-tests.ts:
      - 6 sign-in attempts with wrong password → 429 on 6th
      - Rate limit resets after window
      - Rate limit headers (X-RateLimit-Limit, X-RateLimit-Remaining, Retry-After) present

   e) information-leak-tests.ts:
      - Error responses don't include stack traces
      - Error responses don't echo back user input
      - User enumeration: forgot-password returns 200 for both existing and non-existing emails
      - Login failure message is generic (not "user not found" vs "wrong password")
      - No server version headers
      - HSTS header present
      - X-Content-Type-Options: nosniff
      - X-Frame-Options: DENY

   f) token-security-tests.ts:
      - Access token not in response body of non-token endpoints
      - Refresh token hash stored, not plaintext (query DB directly)
      - DPoP-bound token rejected without proof
      - DPoP proof replay rejected
      - Token not present in Pino log output (check log mock)

2. HARDENING MIDDLEWARE — verify or add:
   - CSRF: For cookie-authenticated routes, require custom header (x-bastion-csrf)
     that triggers CORS preflight. Middleware rejects cookie-auth requests without it.
   - Input length limits: body max 100KB via Fastify bodyLimit.
   - URL parameter sanitization: strip null bytes, normalize unicode.
   - Response sanitization: never echo request input in error messages.

3. Create docs/SECURITY-CHECKLIST.md:
   Ordered checklist of all security controls that can be used as PR review gates:
   [ ] Input validated with Zod
   [ ] No raw SQL (Drizzle only)
   [ ] No secrets in logs
   [ ] Rate limiting on auth endpoints
   [ ] CSRF protection on cookie-auth routes
   [ ] Authorization check via OpenFGA
   [ ] Audit log for security events
   [ ] Error responses leak no internals
   [ ] Token lifetimes within policy
   [ ] Session invalidated on password change

Run: pnpm --filter @bastion/auth-server test -- tests/security/
ALL security tests must pass. No exemptions.
```

**Expected Outputs:** tests/security/ (6 test files), CSRF middleware, SECURITY-CHECKLIST.md.

**Validation:**

```bash
pnpm --filter @bastion/auth-server test -- tests/security/
pnpm --filter @bastion/auth-server test:coverage
```

**Done Criteria:** All security tests pass. No information leaks. CSRF enforced on cookie routes. Security checklist documented.

---

## Step 12: Client SDK

**Goal:** Build @bastion/auth-sdk — a TypeScript SDK for consuming applications to integrate with Bastion.

**Inputs:** Steps 5 (OpenAPI spec), Steps 1 (auth-types).

**Prompt:**

```
Read AGENTS.md. You are the SDK Agent building @bastion/auth-sdk.

Build a lightweight TypeScript SDK for applications to integrate with Bastion.

1. src/client.ts:
   createBastionClient(config:{baseUrl, clientId, clientSecret?, tenantId}): BastionClient
   Methods:
   - signIn({email, password}): Promise<TokenResponse>
   - signUp({email, password, displayName?}): Promise<TokenResponse>
   - refreshTokens(refreshToken): Promise<TokenResponse>
   - revokeToken(token): Promise<void>
   - logout(): Promise<void>
   - getUserInfo(accessToken): Promise<UserInfo>
   - verifyAccessToken(token): Promise<AccessTokenPayload> (local JWT verification using JWKS)
   Uses native fetch(). Automatically includes x-tenant-id header.
   Auto-fetches and caches JWKS from .well-known/jwks.json.

2. src/middleware/fastify-auth.ts:
   bastionAuthPlugin(config): Fastify plugin that:
   - Fetches JWKS on startup, refreshes periodically
   - Adds preHandler verifying bearer token
   - Attaches req.user with typed payload
   - Exports requireScopes([]) helper

3. src/middleware/express-auth.ts:
   bastionAuthMiddleware(config): Express middleware (same functionality).

4. src/types.ts: Re-export relevant types from @bastion/auth-types for SDK consumers.

5. README.md: Complete usage guide with examples for Fastify and Express integration.

Tests: client methods call correct endpoints with correct params, JWKS caching works,
middleware verifies tokens, expired token rejected. Use msw for HTTP mocking.
Target: 99%+.
```

**Expected Outputs:** client.ts, middleware/ (2 files), types.ts, README, tests.

**Validation:** `pnpm --filter @bastion/auth-sdk test:coverage && pnpm --filter @bastion/auth-sdk typecheck`

---

## Step 13: Full Integration Test Suite

**Goal:** End-to-end integration tests covering complete user journeys across all components.

**Inputs:** Steps 1-12 (entire system).

**Prompt:**

```
Read AGENTS.md. You are the Test Agent creating the final integration test suite.

Create apps/auth-server/tests/integration/e2e/ with FULL journey tests using
testcontainers (PostgreSQL 17 + Valkey 8) and Supertest against createApp().

1. complete-auth-journey.integration.test.ts:
   - Create tenant (admin API)
   - Create client app (web SPA type)
   - Sign up user
   - Verify email (mock code from Valkey)
   - Sign in → receive tokens
   - Verify access token (call /userinfo)
   - Refresh tokens → receive new tokens
   - Old refresh token reuse → family revoked (reuse detection test)
   - List sessions → see active session
   - Revoke session
   - Logout → session destroyed, refresh tokens revoked
   - Sign in again → new session

2. mfa-journey.integration.test.ts:
   - Sign up + sign in (no MFA)
   - Enroll TOTP → receive secret
   - Verify TOTP → enrolled, receive backup codes
   - Sign out
   - Sign in → MFA required response
   - Submit TOTP code → full tokens
   - Use backup code instead → works
   - Backup code reuse → rejected

3. multi-tenant-isolation.integration.test.ts:
   - Create tenant A and tenant B
   - Create users in each
   - Sign in as tenant A user → access tenant A data
   - Cannot access tenant B data (RLS blocks)
   - Admin of tenant A cannot manage tenant B users
   - OpenFGA permission checks scoped per tenant

4. admin-management.integration.test.ts:
   - Admin creates users, assigns roles, manages clients
   - Permission checks enforce authorization (non-admin gets 403)
   - Audit log records all admin actions
   - Pagination works correctly

5. client-configuration.integration.test.ts:
   - Create client with refreshTokenEnabled: false → sign-in returns no refresh token
   - Create client with dpopRequired: true → sign-in requires DPoP proof
   - Create client with mfaRequired: true → sign-in enforces MFA
   - Update client settings → behavior changes dynamically

6. error-handling.integration.test.ts:
   - Malformed JSON → 400
   - Oversized body → 413
   - Unknown route → 404
   - Internal error → 500 with no details
   - Rate limit exceeded → 429 with Retry-After

Run ALL integration tests. Report: total tests, pass rate, execution time.
Target: All pass. This is the acceptance test for the entire system.
```

**Expected Outputs:** 6 integration test files in tests/integration/e2e/.

**Validation:**

```bash
pnpm docker:test-up
pnpm --filter @bastion/auth-server test:integration
pnpm docker:test-down
```

**Done Criteria:** All e2e journeys pass. Multi-tenant isolation proven. MFA flow works. Client config dynamic behavior verified.

---

## Step 14: Documentation and Release Checklist

**Goal:** Final documentation, ADRs, deployment guide, and release validation.

**Inputs:** Steps 0-13 (complete system).

**Prompt:**

```
Read AGENTS.md. You are the Docs Agent finalizing documentation.

1. ROOT README.md — Complete rewrite:
   - Project overview (what Bastion does, who it's for)
   - Architecture diagram (text-based: Client → Fastify → Services → DB/Valkey/OpenFGA/Logto)
   - Tech stack table with versions
   - Quick start (5 commands: clone, install, docker up, migrate, dev)
   - Configuration reference (link to AGENTS.md Section 12)
   - API documentation link (OpenAPI spec)
   - Development guide (how to add a feature, test expectations)
   - Deployment guide (Docker, Kubernetes hints)
   - Security model overview
   - Contributing guidelines
   - License (MIT)

2. ADRs — docs/adr/:
   0001-use-logto-as-idp.md (vs Keycloak, Ory, oidc-provider)
   0002-openfga-for-authorization.md (vs Casbin, OPA, Cerbos)
   0003-valkey-over-redis.md (license, performance, Linux Foundation backing)
   0004-jwt-over-paseto.md (ecosystem, standards compatibility)
   0005-drizzle-over-prisma.md (SQL control, RLS support, bundle size)
   0006-bff-pattern-for-spa.md (security rationale per IETF draft)
   Each ADR: Status, Context, Decision, Consequences, Alternatives Considered.

3. docs/DEPLOYMENT.md:
   - Docker Compose production setup (with TLS termination notes)
   - Environment variable reference
   - Database migration strategy
   - Key rotation procedures
   - Backup and recovery
   - Monitoring setup (Prometheus + Grafana dashboard suggestions)
   - Scaling guidance (horizontal scaling of auth-server, PG read replicas)

4. docs/SECURITY-MODEL.md:
   - Threat model (STRIDE applied to each component)
   - Authentication flow security analysis
   - Token security (DPoP, rotation, binding)
   - Session security
   - Multi-tenant isolation guarantees
   - Incident response hooks
   - Break-glass admin access procedure

5. FINAL VALIDATION — Run everything:
   pnpm install
   pnpm build
   pnpm typecheck
   pnpm lint
   pnpm test
   pnpm test:coverage
   pnpm docker:test-up
   pnpm --filter @bastion/auth-server test:integration
   pnpm docker:test-down
   pnpm --filter @bastion/openapi-spec validate

   Report:
   - Total test count across all packages
   - Overall coverage percentages
   - Any remaining issues or known gaps
   - Confirm Definition of Done (AGENTS.md Section 11) met for every module

6. Create CHANGELOG.md with initial release notes (v1.0.0-alpha).
```

**Expected Outputs:** Updated README, 6 ADRs, DEPLOYMENT.md, SECURITY-MODEL.md, CHANGELOG.md. Full validation pass.

**Validation:**

```bash
pnpm install && pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
```

**Done Criteria:**

- All tests pass across all packages.
- Coverage meets or exceeds thresholds everywhere.
- All documentation is complete and accurate.
- OpenAPI spec validates.
- Docker compose starts all services.
- The system is ready for team onboarding.

---

## Appendix: Prompt Dependency Graph

```
Step 0 (Scaffold)
  └── Step 1 (Types)
       └── Step 2 (Database)
            ├── Step 3A [PARALLEL] (Tokens)
            ├── Step 3B [PARALLEL] (Passwords/MFA)
            ├── Step 3C [PARALLEL] (Sessions/Crypto)
            └── Step 3D [PARALLEL] (AuthZ/OpenFGA)
                 └── Step 3-MERGE
                      ├── Step 4A [PARALLEL] (Observability)
                      └── Step 4B [PARALLEL] (Event Bus)
                           └── Step 4-MERGE
                                └── Step 5 (OpenAPI Spec)
                                     └── Step 6 (Server Shell)
                                          └── Step 7 (Auth Routes)
                                               └── Step 8 (MFA Routes)
                                                    └── Step 9 (Admin Routes)
                                                         └── Step 10 (CI/CD)
                                                              └── Step 11 (Security Hardening)
                                                                   └── Step 12 (Client SDK)
                                                                        └── Step 13 (E2E Tests)
                                                                             └── Step 14 (Docs + Release)
```

## Appendix: Estimated Effort

| Step                        | Estimated Agent Time      | Cumulative |
| --------------------------- | ------------------------- | ---------- |
| 0: Scaffold                 | 1-2 hours                 | 2h         |
| 1: Types                    | 2-3 hours                 | 5h         |
| 2: Database                 | 3-4 hours                 | 9h         |
| 3A-D: Core (parallel)       | 3-4h each, ~4h wall clock | 13h        |
| 3-MERGE                     | 1 hour                    | 14h        |
| 4A-B: Obs+Events (parallel) | 2-3h each, ~3h wall clock | 17h        |
| 5: OpenAPI                  | 2-3 hours                 | 20h        |
| 6: Server Shell             | 3-4 hours                 | 24h        |
| 7: Auth Routes              | 4-6 hours                 | 30h        |
| 8: MFA Routes               | 3-4 hours                 | 34h        |
| 9: Admin Routes             | 3-4 hours                 | 38h        |
| 10: CI/CD                   | 1-2 hours                 | 40h        |
| 11: Security                | 3-4 hours                 | 44h        |
| 12: SDK                     | 2-3 hours                 | 47h        |
| 13: E2E Tests               | 3-4 hours                 | 51h        |
| 14: Docs + Release          | 2-3 hours                 | 54h        |

**Total: ~50-60 agent-hours** (with parallelization, ~40-45 wall-clock hours)

---

_End of PromptBook.md — Execute in order. Trust the process. Ship quality._

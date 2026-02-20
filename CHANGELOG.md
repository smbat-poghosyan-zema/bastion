# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0-alpha] - 2026-02-11

### Added

#### Platform

- Turborepo monorepo with pnpm workspaces, TypeScript 5.6+ strict mode, ESM-first.
- Multi-stage production Dockerfile (< 200 MB, non-root user).
- Docker Compose for local development (PostgreSQL 17, Valkey 8.x, OpenFGA, Logto).
- Docker Compose for isolated test environment.
- GitHub Actions CI pipeline: typecheck, lint, unit tests, integration tests, coverage gate.
- GitHub Actions release pipeline: semantic versioning, Docker image build and push to GHCR.

#### `@bastion/auth-types`

- BastionError hierarchy: AuthenticationError, AuthorizationError, ValidationError, RateLimitError, TenantError, NotFoundError, ConflictError, InternalError.
- Result<T, E> type with ok(), err(), isOk(), isErr(), unwrap(), unwrapOr(), mapResult(), flatMapResult().
- Zod schemas for all domain models: User, Tenant, Session, RefreshToken, AuthCode, ClientApp, Credential, Role, Permission, AuditLog.
- Request/response schemas for auth and admin APIs.
- Event payload schemas for auth and admin events.
- Shared constants: TOKEN_DEFAULTS, COOKIE_DEFAULTS, MAX_LOGIN_ATTEMPTS.

#### `@bastion/auth-core`

- JWT token management: ES256 signing/verification, JWKS endpoint, access tokens, ID tokens.
- Refresh token generation with SHA-256 hashing, rotation, and family-based reuse detection.
- DPoP (Demonstrating Proof-of-Possession, RFC 9449) support.
- Password hashing with Argon2id (OWASP parameters) and automatic rehashing.
- HIBP breach detection via k-anonymity API.
- Configurable password policies (length, complexity).
- MFA: TOTP generation/verification, WebAuthn (FIDO2), backup codes.
- Key management with in-memory key rotation.
- Valkey-backed session store with per-user limits (5 concurrent) and automatic TTL.
- Secure cookie configuration (httpOnly, secure, sameSite=lax).

#### `@bastion/auth-db`

- Drizzle ORM schema definitions for 13 tables: tenants, users, credentials, sessions, refresh_tokens, auth_codes, client_apps, roles, permissions, role_permissions, user_roles, audit_logs.
- SQL migrations: initial schema, RLS policies, performance indexes.
- PostgreSQL Row-Level Security for multi-tenant isolation.
- withTenantContext() for scoped database operations.
- Query builders for all domain entities.
- Database connection factory with health checks.
- Development seed data.

#### `@bastion/auth-authz`

- OpenFGA client wrapper with check(), batchCheck(), listObjects(), listRelations().
- Authorization model (types: user, tenant, role, resource; relations: admin, member, assignee, owner, viewer, editor).
- Permission middleware: requirePermission(), requireAnyPermission(), requireAllPermissions().
- Tuple management for granting/revoking permissions.

#### `@bastion/auth-events`

- Event bus abstraction over Valkey Streams.
- Publish, read, and acknowledge operations.
- Retry handler with exponential backoff.
- Zod-validated event schemas for all auth and admin events.

#### `@bastion/auth-observability`

- Pino structured logger with automatic redaction (password, token, authorization, cookies).
- OpenTelemetry SDK 2.0 tracing with auto-instrumentation.
- Request-scoped metrics (count, duration, errors).
- AsyncLocalStorage-based request context (Fastify plugin).
- Audit logger with optional event bus integration.

#### `@bastion/auth-sdk`

- createBastionClient() HTTP client: signIn, signUp, refreshTokens, revokeToken, logout, getUserInfo, verifyAccessToken.
- Fastify auth plugin with JWKS-based token verification.
- Express auth middleware with Bearer token validation.
- BastionApiError with code, statusCode, details, retryAfter.

#### `@bastion/openapi-spec`

- OpenAPI 3.1 specification for all auth and admin endpoints.
- Auto-generated TypeScript types via openapi-typescript.

#### `apps/auth-server`

- Fastify-based authentication API.
- Routes: /auth (sign-in, sign-up, sign-out, refresh, revoke, password-reset), /mfa (enroll, verify, backup-codes), /sessions (list, revoke), /admin (users, tenants, roles, clients), /health (live, ready).
- Middleware: CSRF protection, error handling, request logging, response sanitization, URL sanitization, body size limits.
- Plugins: authentication, database, rate limiting, readiness checks, security headers, session management, tenant resolution, Valkey connection, authorization model.
- Services: auth-service, mfa-service, admin-service.
- Comprehensive test suite: unit tests, integration tests, security tests (injection, auth bypass, information leak, session security, token security, rate limiting, hardening).

#### `apps/admin-api`

- Stub Fastify server for tenant and user management.

#### Documentation

- AGENTS.md: AI agent operating manual with golden rules, coding standards, testing requirements, security standards.
- PromptBook.md: Sequential build prompt sequence (Steps 0-7).
- Architecture Decision Records (ADR 0001-0006).
- Deployment guide (DEPLOYMENT.md).
- Security model documentation (SECURITY-MODEL.md).
- Security checklist (SECURITY-CHECKLIST.md).
- Package-level READMEs for all packages.
- PR template and CI/CD workflow documentation.

### Security

- ES256 (ECDSA P-256) for all token signing with algorithm pinning (no algorithm confusion).
- Argon2id password hashing with OWASP-recommended parameters.
- HIBP breach detection using k-anonymity (only hash prefix transmitted).
- Refresh token rotation with family-based reuse detection.
- PostgreSQL RLS for tenant data isolation.
- CSRF protection via custom header (x-bastion-csrf).
- Rate limiting: 100 req/min per IP with standard headers.
- Account lockout after 5 failed login attempts.
- Secure cookie defaults (httpOnly, secure, sameSite=lax).
- Response sanitization: no stack traces, no technology disclosure, anti-enumeration messages.
- Helmet security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options).
- Input validation with Zod on all external input.
- No secrets in code, logs, or test fixtures.

[1.0.0-alpha]: https://github.com/bastion-auth/bastion/releases/tag/v1.0.0-alpha

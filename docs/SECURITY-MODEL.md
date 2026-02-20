# Security Model

This document describes Bastion's security architecture, threat model, and the controls that protect authentication and authorization flows.

---

## Authentication Flows

### Password-Based Sign-In

```
Client                  auth-server              PostgreSQL    Valkey
  │                         │                        │           │
  │  POST /auth/sign-in     │                        │           │
  │  {email, password,      │                        │           │
  │   tenantId}             │                        │           │
  │────────────────────────▶│                        │           │
  │                         │  Validate Zod schema   │           │
  │                         │  Check rate limit       │           │
  │                         │                        │           │
  │                         │  SELECT user BY email  │           │
  │                         │───────────────────────▶│           │
  │                         │◀───────────────────────│           │
  │                         │                        │           │
  │                         │  Argon2id verify       │           │
  │                         │  (in-process)          │           │
  │                         │                        │           │
  │                         │  [If MFA enabled]      │           │
  │  202 {mfaToken}         │  Return MFA challenge  │           │
  │◀────────────────────────│                        │           │
  │                         │                        │           │
  │                         │  [If MFA not enabled]  │           │
  │                         │  Create session         │           │
  │                         │──────────────────────────────────▶│
  │                         │  Issue tokens           │           │
  │  200 Set-Cookie:sid     │                        │           │
  │  {accessToken, idToken} │                        │           │
  │◀────────────────────────│                        │           │
```

**Security controls at each step:**

1. **Input validation** — Zod schema rejects malformed input (SQL injection payloads, oversized strings).
2. **Rate limiting** — 100 req/min per IP. Failed login attempts tracked per tenant+email with account lockout after 5 failures.
3. **Timing-safe comparison** — Argon2id verification uses constant-time comparison to prevent timing attacks.
4. **Anti-enumeration** — Sign-in failure always returns "Invalid credentials" regardless of whether the email exists.
5. **MFA gate** — If MFA is enabled, tokens are not issued until the second factor is verified.

### Token Lifecycle

```
┌──────────────┐
│ Access Token │  ES256 JWT, 15-minute TTL
│  (stateless) │  Verified by any service with the JWKS public key
└──────┬───────┘
       │ issued alongside
┌──────▼───────┐
│Refresh Token │  64-byte crypto-random, SHA-256 hashed for storage
│  (stateful)  │  7-day TTL (web: 24h), stored in PostgreSQL
└──────┬───────┘
       │ bound to
┌──────▼───────┐
│   Session    │  Stored in Valkey with automatic TTL
│              │  Per-user limit: 5 concurrent sessions
└──────────────┘
```

**Token security properties:**

| Property        | Access Token               | Refresh Token                    | ID Token          |
| --------------- | -------------------------- | -------------------------------- | ----------------- |
| Format          | JWT (ES256)                | Opaque (64 bytes)                | JWT (ES256)       |
| Storage         | In-memory / SDK            | Server-side (PostgreSQL)         | Client            |
| TTL             | 15 minutes                 | 7 days (mobile) / 24 hours (web) | 1 hour            |
| Rotation        | N/A — re-issued on refresh | Rotated on every use             | N/A               |
| Reuse detection | N/A                        | Yes — family revocation          | N/A               |
| Revocation      | Expires naturally          | Explicit revocation              | Expires naturally |

### Refresh Token Rotation

```
Client              auth-server           PostgreSQL
  │                      │                     │
  │ POST /auth/refresh   │                     │
  │ {refreshToken}       │                     │
  │─────────────────────▶│                     │
  │                      │ Hash token (SHA-256)│
  │                      │ Lookup by hash      │
  │                      │────────────────────▶│
  │                      │◀────────────────────│
  │                      │                     │
  │                      │ [Token valid]       │
  │                      │ Revoke old token    │
  │                      │ Issue new pair      │
  │                      │────────────────────▶│
  │                      │                     │
  │ 200 {newAccessToken, │                     │
  │      newRefreshToken}│                     │
  │◀─────────────────────│                     │
  │                      │                     │
  │                      │ [Token reused]      │
  │                      │ REVOKE ENTIRE FAMILY│
  │                      │────────────────────▶│
  │ 401 token_reused     │                     │
  │◀─────────────────────│                     │
```

**Reuse detection:** Each refresh token belongs to a "family" (linked to the original grant). If a previously-used refresh token is presented again, the entire family is revoked — this detects token theft where an attacker replays a stolen refresh token.

---

## Authorization Model

### OpenFGA Relationship Model

Bastion uses OpenFGA's Zanzibar-inspired type system to model authorization:

```
type user

type tenant
  relations
    define admin: [user]
    define member: [user]

type role
  relations
    define assignee: [user]
    define parent: [tenant]

type resource
  relations
    define owner: [user]
    define viewer: [user, role#assignee]
    define editor: [user, role#assignee]
    define parent: [tenant]
```

### Permission Check Flow

```
Request                auth-server              OpenFGA
  │                        │                       │
  │ GET /resource/123      │                       │
  │ Cookie: session_id     │                       │
  │ x-bastion-csrf: 1      │                       │
  │───────────────────────▶│                       │
  │                        │ Resolve session       │
  │                        │ Extract userId, tenant │
  │                        │                       │
  │                        │ Check({               │
  │                        │   user: user:X,       │
  │                        │   relation: viewer,   │
  │                        │   object: resource:123│
  │                        │ })                    │
  │                        │──────────────────────▶│
  │                        │◀──────────────────────│
  │                        │ allowed: true/false   │
  │                        │                       │
  │ 200 / 403              │                       │
  │◀───────────────────────│                       │
```

### Scope-Based Access Control

In addition to ReBAC, Bastion supports OAuth 2.0 scope-based access. Access tokens include a `scope` claim. Route middleware can require specific scopes:

- `requireAuth` — Verifies session or Bearer token.
- `requireScopes(['read:users'])` — Checks the token's scope claim.
- `requirePermission('viewer', 'resource:123')` — Checks OpenFGA.
- `requireAnyPermission([...])` / `requireAllPermissions([...])` — Composite checks.

---

## Multi-Tenant Isolation

### Database Layer (RLS)

Every tenant-scoped table has a `tenant_id` column. PostgreSQL Row-Level Security policies enforce isolation:

```sql
-- Applied via migration 0002_enable_rls.sql
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON users
  USING (tenant_id = current_setting('app.tenant_id')::uuid);
```

Every database request sets the tenant context before executing queries:

```typescript
// Simplified from @bastion/auth-db/src/tenant-context.ts
await withTenantContext(db, tenantId, async (tx) => {
  // All queries within this callback see only data
  // belonging to tenantId — enforced by PostgreSQL RLS.
  return await tx.select().from(users);
});
```

### Session Layer

Sessions are stored in Valkey with tenant-scoped keys (`bastion:{tenantId}:session:{sessionId}`). Session listing is scoped to `userId + tenantId`. Cross-tenant session access is not possible by design.

### Token Layer

Access tokens include a `tenant_id` claim. Refresh tokens are stored with a `tenant_id` column and a uniqueness constraint. A refresh token issued for Tenant A cannot be used to obtain tokens for Tenant B.

---

## Threat Mitigations

### OWASP Top 10

| Threat                            | Mitigation                                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **A01 Broken Access Control**     | OpenFGA permission checks on every protected route; RLS at database layer; tenant isolation.         |
| **A02 Cryptographic Failures**    | ES256 for token signing; Argon2id for password hashing; secrets in env vars, never in code.          |
| **A03 Injection**                 | Zod input validation; Drizzle ORM parameterized queries; no raw SQL in app code.                     |
| **A04 Insecure Design**           | BFF pattern keeps tokens server-side; short-lived JWTs; refresh token rotation.                      |
| **A05 Security Misconfiguration** | Strict TypeScript; validated env config at startup; Helmet security headers; `x-powered-by` removed. |
| **A06 Vulnerable Components**     | Approved dependency list; forbidden dependencies enforced; `pnpm audit` in CI.                       |
| **A07 Auth Failures**             | Account lockout; rate limiting; MFA support; password breach detection (HIBP).                       |
| **A08 Data Integrity Failures**   | JWT signature verification; refresh token hash comparison; migration checksums.                      |
| **A09 Logging & Monitoring**      | Pino structured logging; OTel distributed tracing; audit events; no secrets in logs.                 |
| **A10 SSRF**                      | No user-controlled URL fetching in auth flows; HIBP uses k-anonymity (only hash prefix sent).        |

### Session Security

- **Session fixation** — New session ID generated on every authentication event.
- **Session hijacking** — Cookies are `httpOnly` (no JavaScript access), `secure` (HTTPS only), `sameSite=lax` (CSRF mitigation).
- **Session limit** — Maximum 5 concurrent sessions per user. Oldest session evicted when limit exceeded.

### CSRF Protection

- State-changing requests with cookie authentication require a custom header (`x-bastion-csrf`).
- Bearer token-authenticated requests are exempt (tokens are not sent automatically by browsers).
- GET/HEAD/OPTIONS are exempt (safe methods).

### Rate Limiting

- Global: 100 requests/minute per IP.
- Rate limit headers in every response: `x-ratelimit-limit`, `x-ratelimit-remaining`.
- 429 responses include `Retry-After` header.
- Application-level rate limiting via `rate-limiter-flexible` (backed by Valkey).

### Error Handling

- Internal errors (5xx) return a generic message: `"Internal server error."` — no stack traces, no database details.
- Authentication failures use anti-enumeration messages: `"Invalid credentials."` regardless of which credential was wrong.
- Password reset always returns 200 regardless of email existence.
- Response headers sanitized: `x-powered-by` and `server` headers removed.

---

## Password Security

| Parameter    | Value                  | Rationale                                                               |
| ------------ | ---------------------- | ----------------------------------------------------------------------- |
| Algorithm    | Argon2id               | OWASP recommended; resistant to GPU and side-channel attacks.           |
| Memory cost  | 19 MiB (OWASP minimum) | Balance between security and server resources.                          |
| Time cost    | 2 iterations           | OWASP recommended minimum.                                              |
| Parallelism  | 1                      | Prevents memory-bandwidth attacks.                                      |
| Min length   | 12 characters          | NIST SP 800-63B recommendation.                                         |
| Max length   | 128 characters         | Prevents Argon2 DoS via extremely long inputs.                          |
| Breach check | HIBP k-anonymity       | Only SHA-1 prefix (5 chars) is sent; full hash never leaves the server. |

### Password Rehashing

On successful login, the stored hash parameters are compared against current policy. If they differ (e.g., after a configuration update), the password is rehashed transparently.

---

## Key Management

- Signing keys are ES256 (ECDSA P-256) key pairs.
- Key rotation is supported via the `@bastion/auth-core/crypto` key manager.
- JWKS endpoint (`/.well-known/jwks.json`) publishes the current public key(s) for stateless verification.
- Private keys are stored in memory only — loaded from environment or secrets manager at startup.

---

## Audit Trail

All security-relevant events are logged and optionally published to the Valkey event bus:

| Event                      | Data Logged                                              |
| -------------------------- | -------------------------------------------------------- |
| `user.signed_in`           | userId, tenantId, timestamp, IP (hashed), userAgent      |
| `user.signed_up`           | userId, tenantId, timestamp                              |
| `user.signed_out`          | userId, tenantId, sessionId                              |
| `auth.failed`              | tenantId, email (hashed), reason, IP (hashed), timestamp |
| `mfa.enrolled`             | userId, tenantId, mfaType, timestamp                     |
| `mfa.verified`             | userId, tenantId, mfaType, timestamp                     |
| `password.changed`         | userId, tenantId, timestamp                              |
| `password.reset_requested` | tenantId, timestamp                                      |
| `password.reset_completed` | userId, tenantId, timestamp                              |
| `token.refreshed`          | userId, tenantId, timestamp                              |
| `token.revoked`            | userId, tenantId, reason, timestamp                      |
| `session.evicted`          | userId, tenantId, sessionId, reason                      |

**Never logged:** passwords, tokens, secrets, API keys, private keys, full email addresses, or other PII.

# Security Checklist — Bastion Auth Platform

> This checklist must be reviewed before every release. All items must be verified.

---

## 1. Authentication

- [ ] All passwords hashed with Argon2id (OWASP recommended parameters)
- [ ] Password policy enforced: minimum 12 characters, maximum 128 characters
- [ ] Account lockout after 5 failed login attempts (15-minute lockout)
- [ ] Login attempt tracking per tenant + email
- [ ] Password rehash on login if hash parameters are outdated
- [ ] MFA support: TOTP, WebAuthn, backup codes
- [ ] MFA challenge issued before token issuance when MFA is enabled
- [ ] Email verification flow with time-limited tokens
- [ ] Password reset tokens are single-use and time-limited (1 hour)
- [ ] All existing sessions and refresh tokens revoked on password reset

## 2. Token Security

- [ ] Access tokens: ES256 (ECDSA P-256), short-lived (15 minutes default)
- [ ] Refresh tokens: 64 bytes crypto-random, SHA-256 hashed for storage
- [ ] Refresh token rotation on every use (new token issued, old revoked)
- [ ] Refresh token reuse detection with family revocation
- [ ] Token revocation endpoint always returns 200 (RFC 7009 compliance)
- [ ] DPoP (Demonstrating Proof-of-Possession) support available
- [ ] No tokens or secrets exposed in error responses
- [ ] No tokens or secrets written to logs

## 3. Session Security

- [ ] Sessions stored in Valkey with automatic TTL expiration
- [ ] Per-user session limit (5 concurrent sessions)
- [ ] Oldest session evicted when limit is exceeded
- [ ] Session cookies: `httpOnly`, `secure`, `sameSite=lax`
- [ ] Session data sanitized before API response (no tenantId leak)
- [ ] Session destruction requires authentication

## 4. CSRF Protection

- [ ] Custom header (`x-bastion-csrf`) required for cookie-authenticated state-changing requests
- [ ] CSRF check bypassed for Bearer-token-authenticated requests
- [ ] GET/HEAD/OPTIONS requests exempt from CSRF validation
- [ ] CORS configured with explicit origin allowlist (no wildcards in production)

## 5. Input Validation

- [ ] All external input validated with Zod schemas before processing
- [ ] Email field validates email format (rejects SQL injection payloads)
- [ ] Password field accepts strings only (rejects NoSQL injection objects)
- [ ] Display name validated with length constraints
- [ ] Request body size limited (1 MB default)
- [ ] URL paths sanitized: path traversal (`../`), null bytes (`%00`) rejected
- [ ] Prototype pollution prevented: `__proto__` and `constructor` ignored

## 6. SQL Injection Prevention

- [ ] All database queries go through Drizzle ORM (parameterized)
- [ ] No raw SQL strings in application code
- [ ] Raw SQL only in migration files for RLS policies

## 7. Rate Limiting

- [ ] Global rate limit: 100 requests/minute per IP
- [ ] Rate limit headers included in responses (`x-ratelimit-limit`, `x-ratelimit-remaining`)
- [ ] `Retry-After` header on 429 responses
- [ ] Rate limits tracked independently per IP address

## 8. Error Handling & Information Disclosure

- [ ] Internal errors (500) return generic "Internal server error." message
- [ ] Stack traces never exposed in HTTP responses
- [ ] Database error details never exposed to clients
- [ ] Password reset always returns 200 regardless of email existence (anti-enumeration)
- [ ] Sign-in failure uses generic "Invalid credentials." message
- [ ] Server version and technology stack not exposed in headers or error bodies
- [ ] `x-powered-by` and `server` headers removed
- [ ] 404 responses do not suggest valid routes

## 9. Response Security

- [ ] `Cache-Control: no-store, no-cache, must-revalidate, private` on all responses
- [ ] `Pragma: no-cache` on all responses
- [ ] Helmet security headers configured:
  - [ ] Content-Security-Policy: `default-src 'self'`; `frame-ancestors 'none'`
  - [ ] HSTS: `max-age=31536000; includeSubDomains; preload`
  - [ ] X-Content-Type-Options: `nosniff`
  - [ ] X-Frame-Options: `DENY`
- [ ] All responses use `application/json` content type

## 10. Multi-Tenancy

- [ ] Tenant context required for all auth operations
- [ ] Tenant ID validated against Valkey cache / database
- [ ] Refresh token tenant isolation enforced (cross-tenant refresh rejected)
- [ ] Session listing scoped to user + tenant
- [ ] Admin operations require per-tenant authorization via OpenFGA

## 11. Audit Logging

- [ ] All authentication events logged (sign-in, sign-up, sign-out)
- [ ] Failed login attempts logged
- [ ] MFA challenge issuance logged
- [ ] Password reset request and completion logged
- [ ] Email verification logged
- [ ] Admin operations logged with actor context
- [ ] No sensitive data in logs (passwords, tokens, secrets, PII)

## 12. Authorization

- [ ] Admin routes require authentication AND OpenFGA permission check
- [ ] Protected routes use `requireAuth` preHandler
- [ ] Scope-based access control available via `requireScopes`
- [ ] Permission denied returns 403 with generic message

## 13. Configuration Security

- [ ] All environment variables validated at startup with Zod
- [ ] Missing required variables cause immediate process exit
- [ ] Secrets loaded from environment (not hardcoded)
- [ ] Test fixtures use deterministic test values, never real credentials

## 14. Dependency Security

- [ ] Only approved dependencies from AGENTS.md allowed list
- [ ] No `jsonwebtoken` (use `jose`)
- [ ] No `express` (use `fastify`)
- [ ] No `lodash` (use native JS)
- [ ] No `axios` (use native `fetch`)
- [ ] Dependencies audited regularly (`pnpm audit`)

---

## Security Test Coverage

| Category                                       | Test File                                 | Status   |
| ---------------------------------------------- | ----------------------------------------- | -------- |
| Injection (SQL, NoSQL, XSS, Header, Prototype) | `tests/security/injection.test.ts`        | Required |
| Authentication Bypass                          | `tests/security/auth-bypass.test.ts`      | Required |
| Session Security                               | `tests/security/session-security.test.ts` | Required |
| Rate Limiting                                  | `tests/security/rate-limit.test.ts`       | Required |
| Information Disclosure                         | `tests/security/information-leak.test.ts` | Required |
| Token Security                                 | `tests/security/token-security.test.ts`   | Required |
| Hardening (CSRF, Body Limit, URL, Response)    | `tests/security/hardening.test.ts`        | Required |

---

_Last reviewed: 2026-02-11_
_Next review due: Before next release_

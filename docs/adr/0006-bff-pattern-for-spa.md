# ADR-0006: Backend-for-Frontend (BFF) Pattern for SPA

## Status

Accepted

## Context

Bastion's `login-ui` is a React single-page application (SPA) that handles user-facing authentication flows (login, registration, MFA challenge, consent). SPAs interacting with OAuth 2.0 / OIDC have well-documented security challenges:

1. **Token storage in the browser** — Access and refresh tokens stored in `localStorage` or `sessionStorage` are vulnerable to XSS attacks. Any injected script can exfiltrate tokens.
2. **Public OAuth clients** — SPAs cannot securely store client secrets, making them "public" OAuth clients. While PKCE mitigates authorization code interception, the tokens themselves remain exposed in the browser.
3. **Token refresh** — SPAs must silently refresh tokens, often via hidden iframes or in-memory storage, both of which have reliability and security limitations.

Options considered:

1. **Direct SPA-to-IdP** — The SPA communicates directly with the identity provider using PKCE. Tokens are stored in memory or `sessionStorage`. Simple but exposes tokens to JavaScript.
2. **Backend-for-Frontend (BFF)** — The `auth-server` acts as a confidential OAuth client on behalf of the SPA. Tokens are stored server-side (in Valkey), and the SPA receives only an `httpOnly` session cookie. The SPA never sees access or refresh tokens.
3. **Token handler middleware** — A proxy layer (like a sidecar) that intercepts SPA requests and injects tokens. Similar to BFF but as a separate service, adding operational complexity.

## Decision

Use the **Backend-for-Frontend (BFF) pattern**. The `auth-server` acts as the OAuth confidential client.

Flow:

1. The SPA (`login-ui`) calls `auth-server` endpoints (e.g., `POST /api/v1/auth/sign-in`).
2. `auth-server` authenticates the user (password + optional MFA), issues tokens directly.
3. Access and refresh tokens are stored in Valkey, keyed by session ID.
4. The SPA receives an `httpOnly`, `secure`, `sameSite=lax` session cookie — no tokens are ever sent to the browser.
5. Subsequent API calls from the SPA include the session cookie. `auth-server` resolves the session, retrieves the access token from Valkey, and either uses it directly or passes it downstream.

## Consequences

**Easier:**

- Tokens never reach the browser — XSS cannot steal access or refresh tokens.
- Session cookies with `httpOnly` + `secure` + `sameSite=lax` are the most robust browser credential storage mechanism.
- Token refresh is handled server-side — no hidden iframes, no silent renew race conditions.
- The SPA is simpler: it makes standard API calls with cookies, no OAuth library needed on the frontend.
- CSRF protection via custom header (`x-bastion-csrf`) is straightforward for cookie-based auth.

**Harder:**

- Every SPA request must go through `auth-server` — adds a network hop compared to direct token usage.
- `auth-server` must manage session state (Valkey dependency), whereas stateless JWTs would not require server-side state.
- CORS must be configured carefully to allow cookie-based cross-origin requests between `login-ui` and `auth-server`.
- Server-to-server and mobile clients that can securely store tokens may prefer direct token issuance — Bastion supports both patterns (BFF for SPAs, direct tokens for confidential clients).

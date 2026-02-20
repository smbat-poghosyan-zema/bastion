# ADR-0007: Social Sign-In via Logto OIDC Federation

> **Superseded:** Social sign-in now uses Arctic directly. See [ADR-0008](./0008-arctic-replaces-logto-for-social-sign-in.md).

## Status

Superseded by [ADR-0008](./0008-arctic-replaces-logto-for-social-sign-in.md)

## Context

Bastion supports password-based authentication but users increasingly expect social sign-in (Google, GitHub, etc.) for convenience. Key requirements:

- Social sign-in must work within Bastion's existing multi-tenant architecture.
- Credentials (OAuth client secrets) should be managed platform-wide, not per-tenant.
- Account linking must be safe: auto-link only when the provider email is verified and matches an existing verified Bastion user.
- The solution should support adding new providers (GitHub, Microsoft) without architectural changes.
- Tokens (access/refresh) must never appear in URL query parameters.

Options considered:

1. **Direct OAuth integration** — Each provider integrated individually in auth-server. Maximum control but significant per-provider implementation effort and secret management overhead.
2. **Logto as OIDC broker** — Logto (already deployed, ADR-0001) acts as a federation broker. Social connectors are configured in Logto, and auth-server uses standard OIDC flows against Logto's `/oidc/auth` endpoint with a `direct_sign_in` hint to skip provider selection.
3. **Third-party federation service** — Use an external service (Auth0, WorkOS). Adds vendor dependency and cost.

## Decision

Use **Logto as the OIDC federation broker** for social sign-in.

The auth-server initiates an OIDC Authorization Code + PKCE flow against Logto's OIDC endpoint, using the `direct_sign_in` parameter to route users directly to the selected social provider (e.g., `direct_sign_in=social:google`). After the user authenticates with the provider, Logto handles the upstream OAuth exchange and returns an authorization code to auth-server's callback endpoint.

Key design decisions:

- **Ticket-based token exchange**: After the OIDC callback, the auth-server stores the resulting tokens in Valkey under a short-lived (5 min) single-use ticket and redirects the browser to the UI with the ticket as a query parameter. The UI then exchanges the ticket for tokens via a POST endpoint. This avoids exposing tokens in URLs.
- **PKCE (S256)**: All OIDC flows use Proof Key for Code Exchange for public client security.
- **Single-use state**: OAuth state parameters are stored in Valkey with a 10-minute TTL and consumed atomically via GETDEL to prevent replay attacks.
- **Auto-link by verified email**: When a social login returns a verified email that matches an existing Bastion user, the accounts are automatically linked. Otherwise, a new user is created.
- **Federated identities table**: A new `federated_identities` table tracks the mapping between Bastion users and external provider subjects, enabling multi-provider support per user.
- **Provider adapter pattern**: Provider-specific logic (icons, labels) is isolated in maps keyed by `SocialProvider`, making new providers a configuration change rather than an architectural one.

## Consequences

**Easier:**

- Adding new social providers requires only a Logto connector configuration and a UI icon/label entry.
- Platform-wide OAuth credentials are managed in Logto's admin UI, not in Bastion's codebase.
- OIDC compliance and provider-specific quirks are handled by Logto.
- The ticket exchange pattern can be reused for other callback-based flows.

**Harder:**

- Logto must be running and configured with social connectors for social sign-in to work.
- The `direct_sign_in` parameter is Logto-specific; switching IdPs would require adapting this hint mechanism.
- Account linking by email requires trust in the provider's email verification — if a provider does not verify emails, auto-linking is skipped and a new account is created.
- Two network hops for social auth (browser -> Logto -> provider -> Logto -> auth-server) adds latency compared to direct integration.

# ADR-0008: Arctic Replaces Logto for Social Sign-In

## Status

Accepted

## Context

Bastion previously used Logto as an OIDC federation broker to proxy social sign-in (Google) as described in [ADR-0001](./0001-use-logto-as-idp.md) and [ADR-0007](./0007-social-sign-in-via-logto.md). This approach introduced significant infrastructure complexity:

- Logto required a separate container and a separate PostgreSQL database, adding operational overhead to every deployment.
- Each social auth request incurred OIDC discovery latency (fetching `.well-known/openid-configuration`) plus an extra network hop through the Logto intermediary.
- Logto's `direct_sign_in` hint parameter is Logto-specific; any IdP migration would require adapting this mechanism.
- Bastion already handles all core authentication directly: passwords, sessions, tokens, MFA, and key management. The only thing Logto provided was OAuth provider integration.

The conclusion: Logto's complexity was disproportionate to the value it added, given that Bastion needed only raw OAuth 2.0 provider connectivity.

## Decision

Replace Logto with **[Arctic](https://arcticjs.dev/)** (v3.x) for direct OAuth provider integration.

Arctic is a lightweight, zero-dependency TypeScript OAuth 2.0 library with 50+ built-in providers. The auth-server now talks directly to Google's OAuth endpoints without any OIDC intermediary.

Key design decisions:

- **Direct OAuth 2.0**: Arctic creates the authorization URL and exchanges the authorization code for tokens. No OIDC discovery, no intermediary redirect.
- **`SocialProviderClient` interface**: The former `OIDCClient` abstraction is preserved as `SocialProviderClient` for backward compatibility. Provider adapters implement this interface using Arctic.
- **Provider configuration via environment variables**: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` replace Logto connector configuration.
- **Retained security patterns**: PKCE (S256), single-use state (Valkey GETDEL), ticket-based token exchange, and auto-link by verified email are all preserved from ADR-0007.
- **Retained `federated_identities` table**: The database schema for multi-provider support is unchanged.

## Consequences

**Easier:**

- One fewer service to deploy and maintain — no Logto container, no Logto database.
- Lower latency: no OIDC discovery request, no intermediary redirect hop.
- Simpler local development setup (fewer Docker services).
- Simpler debugging — fewer moving parts, direct OAuth flow visible in logs.
- Adding providers (GitHub, Discord, Microsoft) requires only Arctic config and environment variables; no Logto connector setup in an admin UI.
- Provider credentials are managed in the same secrets system as all other Bastion secrets (Infisical / env vars).

**Harder:**

- Each provider's userinfo format must be handled directly in auth-server — Arctic does not normalize claims across providers.
- No admin UI for managing social connectors; configuration is entirely in environment variables and code.
- OIDC compliance per-provider is manual rather than delegated to Logto's certified implementation.

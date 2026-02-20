# ADR-0001: Use Logto as Identity Provider

> **Superseded:** Bastion no longer uses Logto. See [ADR-0008](./0008-arctic-replaces-logto-for-social-sign-in.md).

## Status

Superseded by [ADR-0008](./0008-arctic-replaces-logto-for-social-sign-in.md)

## Context

Bastion needs an identity provider (IdP) to handle user registration, credential storage, social login, and OIDC-compliant identity issuance. The options considered were:

1. **Build from scratch** — Full control but massive development effort and security risk surface.
2. **Keycloak** — Mature and feature-rich but Java-based, heavy resource footprint (~512 MB+ RAM), complex configuration via XML/Admin UI, and slow startup times.
3. **Logto** — TypeScript/Node.js-native, lightweight, OSS (MIT), self-hosted, OIDC-certified, with a clean management API.
4. **Ory Kratos** — Go-based, headless, powerful but requires significant UI work and has a steeper learning curve for customization.

Key requirements:

- Must be self-hostable (no vendor lock-in).
- Must support OIDC/OAuth 2.0 standards.
- Must provide a management API for programmatic tenant and user provisioning.
- Should align with the Node.js/TypeScript ecosystem for easier debugging and contribution.

## Decision

Use **Logto** (self-hosted, OSS) as the identity provider.

Logto is deployed alongside Bastion via Docker Compose. Bastion uses `openid-client` v6.x (@panva) to communicate with Logto's OIDC endpoints and the Logto Management API for administrative operations (user creation, tenant provisioning).

Bastion does **not** expose Logto directly to end users. Instead, the `auth-server` acts as a Backend-for-Frontend (BFF) that proxies identity operations, adding multi-tenancy, custom MFA flows, and authorization on top.

## Consequences

**Easier:**

- OIDC compliance is handled by a certified provider rather than reimplemented.
- Social login (Google, GitHub, etc.) can be added via Logto connectors without auth-server changes.
- Same runtime (Node.js) simplifies Docker images and debugging.
- Management API enables programmatic user/tenant lifecycle management.

**Harder:**

- Adds a dependency on an external service (must be running for auth to work).
- Logto's schema and data model are separate from Bastion's — data synchronization is needed.
- Upgrading Logto requires testing against Bastion's integration points.
- Some IdP features (e.g., Logto's built-in consent screen) are bypassed in favor of custom flows, which means maintaining custom UI.

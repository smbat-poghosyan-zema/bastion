# ADR-0004: Use JWT (ES256) over PASETO

## Status

Accepted

## Context

Bastion issues tokens for authentication (access tokens, ID tokens) and needs a secure, standards-compliant token format. The two leading candidates:

1. **JWT (JSON Web Token)** — Industry standard (RFC 7519), supported by every language and framework. Flexible algorithm choice, but historically plagued by implementation vulnerabilities (algorithm confusion, weak HMAC keys, `none` algorithm attacks).
2. **PASETO (Platform-Agnostic Security Tokens)** — Designed to address JWT's footguns by removing algorithm negotiation. Opinionated: V4 uses Ed25519 for public tokens. Less ecosystem support.

Key requirements:

- Must be verifiable by consuming applications without calling Bastion (stateless verification).
- Must be compatible with OIDC standards (third-party relying parties).
- Must support asymmetric signing (private key signs, public key verifies via JWKS).
- Must be implementable with audited, maintained libraries.

## Decision

Use **JWT with ES256 (ECDSA P-256)** for all signed tokens, implemented via the `jose` library by @panva.

Specific mitigations for JWT's known weaknesses:

- **Algorithm is fixed in code** (`ES256` only) — never read from the token header. This prevents algorithm confusion attacks.
- **`jose` library** rejects `none` algorithm, enforces key type validation, and is actively maintained by the author of `openid-client` and `node-oidc-provider`.
- **Short-lived access tokens** (15 min) limit the blast radius of token theft.
- **DPoP support** (RFC 9449) available for proof-of-possession, binding tokens to a specific client key pair.

## Consequences

**Easier:**

- Full OIDC compatibility — third-party relying parties and consuming applications all speak JWT natively.
- JWKS endpoint (`/.well-known/jwks.json`) enables stateless token verification by any standard library.
- Massive ecosystem support — debugging tools, documentation, and developer familiarity.
- `jose` is the most security-hardened JWT library in the Node.js ecosystem.

**Harder:**

- JWT requires careful implementation to avoid known pitfalls (mitigated by code-level algorithm pinning and `jose`'s strict defaults).
- Tokens are larger than opaque references (tradeoff for stateless verification).
- P-256 keys are larger than Ed25519 (but compatible with all platforms, including older browsers and HSMs).
- Revoking JWTs before expiry requires either short TTLs (chosen) or a revocation list (not implemented — refresh token revocation covers this use case).

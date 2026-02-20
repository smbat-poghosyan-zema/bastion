# ADR-0002: Use OpenFGA for Authorization

## Status

Accepted

## Context

Bastion requires a flexible authorization system that supports:

- Multi-tenant isolation (users in Tenant A cannot access Tenant B resources).
- Role-based access control (RBAC) for administrative operations.
- Fine-grained, relationship-based access control (ReBAC) for resource-level permissions.
- Low-latency permission checks (< 10 ms p99).

Options considered:

1. **Custom RBAC in PostgreSQL** — Simple role/permission tables with JOIN queries. Easy to build but limited to flat RBAC; modeling hierarchies and relationships requires complex recursive queries.
2. **Casbin** — Policy engine with multiple model support. Flexible but single-process, no built-in distributed store, and the Go library is more mature than the Node.js port.
3. **OPA (Open Policy Agent)** — Rego-based policy engine. Powerful but better suited for infrastructure policies than user-facing authorization. Rego has a steep learning curve.
4. **OpenFGA** — CNCF Incubating project (originated from Auth0/Okta FGA). Purpose-built for fine-grained authorization with a Zanzibar-inspired model. Provides a dedicated server with gRPC/HTTP API, sub-10ms check latency, and a typed authorization model DSL.

## Decision

Use **OpenFGA** as the authorization engine.

OpenFGA runs as a sidecar service alongside Bastion. The `@bastion/auth-authz` package wraps the `@openfga/sdk` client and provides:

- An authorization model defining types (user, tenant, role, resource) and their relations.
- Middleware (`requirePermission`, `requireAnyPermission`, `requireAllPermissions`) for route-level enforcement.
- Tuple management for granting/revoking permissions.

Permission checks are made via the OpenFGA Check API. Relationship tuples are written when users are assigned roles or granted access.

## Consequences

**Easier:**

- ReBAC modeling (e.g., "user X is an admin of tenant Y") is natural in OpenFGA's type system.
- Authorization logic is externalized — changes to permission models don't require code deployments.
- Sub-10ms check latency keeps API response times fast.
- CNCF backing provides confidence in long-term maintenance and community support.

**Harder:**

- Adds another infrastructure dependency (OpenFGA server + its own PostgreSQL database).
- Debugging authorization failures requires understanding OpenFGA's tuple model.
- Tuple consistency must be maintained — if a user is deleted from PostgreSQL, their OpenFGA tuples must also be cleaned up.
- The authorization model DSL has a learning curve for developers unfamiliar with Zanzibar concepts.

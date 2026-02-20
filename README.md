# Bastion

**Self-hosted, cloud-agnostic, multi-tenant Authentication & Authorization microservice.**

Bastion provides a complete AuthN/AuthZ platform that you own and operate. Built on proven open-source components — Arctic for direct OAuth integration, OpenFGA for fine-grained authorization, PostgreSQL for persistence, and Valkey for sessions — it gives you enterprise-grade auth without vendor lock-in.

---

## Architecture

```
                        ┌─────────────────────────────────────────┐
                        │              Client Apps                │
                        │  (SPA, Mobile, Server-to-Server, CLI)   │
                        └──────────┬──────────────┬───────────────┘
                                   │              │
                      ┌────────────▼──┐    ┌──────▼────────┐
                      │   login-ui    │    │   auth-sdk    │
                      │   (React)     │    │  (npm client) │
                      └──────┬────────┘    └──────┬────────┘
                             │                    │
                ┌────────────▼────────────────────▼────────────┐
                │               auth-server (Fastify)          │
                │  ┌──────────┬──────────┬──────────────────┐  │
                │  │  Routes  │Services  │   Middleware      │  │
                │  │  /auth/* │auth-svc  │  CSRF, rate-limit │  │
                │  │  /mfa/*  │mfa-svc   │  tenant, session  │  │
                │  │  /admin/*│admin-svc │  error handler    │  │
                │  └──────────┴──────────┴──────────────────┘  │
                └──┬──────────┬──────────┬──────────┬──────────┘
                   │          │          │          │
          ┌────────▼──┐ ┌────▼─────┐ ┌──▼──────┐ ┌▼──────────┐
          │PostgreSQL  │ │ Valkey   │ │ OpenFGA │ │  Arctic   │
          │  17 + RLS  │ │ 8.x     │ │  (AuthZ)│ │  (OAuth)  │
          │ (Drizzle)  │ │(ioredis)│ │         │ │           │
          └────────────┘ └──────────┘ └─────────┘ └───────────┘
```

## Key Features

- **Multi-tenant by design** — Shared-schema with PostgreSQL Row-Level Security; tenants are isolated at the database layer.
- **Fine-grained authorization** — OpenFGA (CNCF Incubating) provides relationship-based access control alongside scope-based permissions.
- **Token security** — ES256-signed JWTs, short-lived access tokens (15 min), refresh token rotation with reuse detection, DPoP support (RFC 9449).
- **Multi-factor authentication** — TOTP, WebAuthn/FIDO2, and backup codes.
- **Password security** — Argon2id hashing (OWASP parameters), HIBP breach detection, configurable policies.
- **Session management** — Valkey-backed sessions with per-user limits, automatic TTL, and secure cookie defaults.
- **Observability** — Structured logging (Pino), distributed tracing (OpenTelemetry SDK 2.0), request-scoped metrics, audit trail.
- **Client SDK** — Drop-in Fastify plugin and Express middleware for consuming applications.

## Tech Stack

| Component            | Technology                       | Version          |
| -------------------- | -------------------------------- | ---------------- |
| Runtime              | Node.js (TypeScript strict)      | 22 LTS / TS 5.6+ |
| API Framework        | Fastify                          | 5.x              |
| OAuth Client         | Arctic (direct OAuth, no IdP)    | 3.x              |
| Authorization Engine | OpenFGA (CNCF)                   | latest           |
| Database             | PostgreSQL (shared-schema + RLS) | 17               |
| Cache / Sessions     | Valkey (via ioredis)             | 8.x              |
| ORM                  | Drizzle ORM                      | latest           |
| Token Library        | jose (@panva)                    | 6.x              |
| Password Hashing     | argon2 (Argon2id)                | latest           |
| Observability        | Pino + OpenTelemetry SDK 2.0     | latest           |
| Monorepo             | Turborepo + pnpm workspaces      | 2.x / 9.x        |

## Monorepo Structure

```
bastion/
├── apps/
│   ├── auth-server/            # Main auth service (Fastify)
│   └── admin-api/              # Tenant & user management API
├── packages/
│   ├── auth-types/             # Shared types, Zod schemas, error hierarchy
│   ├── auth-core/              # Tokens, passwords, MFA, sessions, crypto
│   ├── auth-db/                # Drizzle schemas, migrations, RLS, queries
│   ├── auth-authz/             # OpenFGA client, authorization model, middleware
│   ├── auth-events/            # Event bus over Valkey Streams
│   ├── auth-observability/     # Pino logger, OTel tracing, metrics, audit
│   ├── auth-sdk/               # Client SDK with Fastify plugin + Express middleware
│   └── openapi-spec/           # OpenAPI 3.1 spec + generated types
├── docker/                     # Compose files (dev + test) + production Dockerfile
├── docs/
│   ├── adr/                    # Architecture Decision Records (0001–0008)
│   ├── DEPLOYMENT.md           # Deployment guide
│   ├── SECURITY-MODEL.md       # Security model documentation
│   └── SECURITY-CHECKLIST.md   # Pre-release security audit checklist
├── scripts/                    # setup.sh, merge-coverage.sh, run-promptbook.sh
├── .github/workflows/          # CI (test + lint + coverage gate) + Release
├── AGENTS.md                   # AI agent operating manual
├── PromptBook.md               # Sequential build prompt sequence
└── CHANGELOG.md                # Release history
```

## Getting Started

### Prerequisites

```bash
node --version    # >= 22.0.0
pnpm --version    # >= 9.0.0
docker --version  # >= 24.0.0
```

### Quick Start

```bash
# Clone and install
git clone <repo-url> && cd bastion
pnpm install

# Start infrastructure (PostgreSQL, Valkey, OpenFGA)
pnpm docker:up

# Copy environment config
cp .env.example .env

# Build all packages
pnpm build

# Verify everything works
pnpm typecheck && pnpm lint && pnpm test
```

### First-Time Setup (Full)

For a complete setup including database migrations and seed data, run the setup script:

```bash
./scripts/setup.sh
```

This will install dependencies, start Docker services, run migrations, seed development data, generate OpenAPI types, and run the full validation suite.

### Development Commands

```bash
pnpm dev                    # Start all apps in dev mode (watch)
pnpm build                  # Build all packages
pnpm typecheck              # TypeScript compilation check
pnpm lint                   # ESLint (zero warnings policy)
pnpm lint:fix               # ESLint with auto-fix
pnpm format                 # Prettier format all files
pnpm test                   # Run all tests
pnpm test:unit              # Unit tests only
pnpm test:integration       # Integration tests (Docker required)
pnpm test:coverage          # Coverage report with threshold enforcement
pnpm docker:up              # Start dev infrastructure
pnpm docker:down            # Stop dev infrastructure
```

### Package-Specific Commands

```bash
# Run tests for a single package
pnpm --filter @bastion/auth-core test

# Build a single package
pnpm --filter @bastion/auth-db build
```

## Environment Variables

Copy `.env.example` to `.env` and configure. Key variables:

| Variable                  | Description                  | Default                                                 |
| ------------------------- | ---------------------------- | ------------------------------------------------------- |
| `DATABASE_URL`          | PostgreSQL connection string | `postgresql://bastion:bastion@localhost:5432/bastion` |
| `VALKEY_URL`            | Valkey connection string     | `redis://localhost:6379`                              |
| `GOOGLE_CLIENT_ID`      | Google OAuth client ID       | _(required for social sign-in)_                       |
| `GOOGLE_CLIENT_SECRET`  | Google OAuth client secret   | _(required for social sign-in)_                       |
| `OPENFGA_API_URL`       | OpenFGA API endpoint         | `http://localhost:8080`                               |
| `JWT_SIGNING_ALGORITHM` | Token signing algorithm      | `ES256`                                               |
| `JWT_ACCESS_TOKEN_TTL`  | Access token TTL (seconds)   | `900` (15 min)                                        |
| `PORT`                  | Auth server port             | `3000`                                                |
| `NODE_ENV`              | Environment                  | `development`                                         |

See `.env.example` for the complete list and `AGENTS.md` Section 12 for detailed documentation.

## Testing

The project enforces strict coverage thresholds:

| Metric     | Minimum |
| ---------- | ------- |
| Statements | 95%     |
| Branches   | 93%     |
| Functions  | 95%     |
| Lines      | 95%     |

Tests are organized by type:

- **Unit tests** (`tests/unit/`) — Pure logic, no I/O. Fast and isolated.
- **Integration tests** (`tests/integration/`) — Test with real databases via testcontainers.
- **Security tests** (`tests/security/`) — Injection, auth bypass, CSRF, rate limiting, information disclosure.

## Documentation

- **[AGENTS.md](./AGENTS.md)** — Comprehensive operating manual: golden rules, coding standards, testing requirements, security standards, dependency policy.
- **[Architecture Decision Records](./docs/adr/)** — Major design decisions with context and rationale (ADR 0001–0008).
- **[Deployment Guide](./docs/DEPLOYMENT.md)** — Production deployment, Docker, infrastructure requirements.
- **[Security Model](./docs/SECURITY-MODEL.md)** — Authentication flows, token lifecycle, authorization model, threat mitigations.
- **[Security Checklist](./docs/SECURITY-CHECKLIST.md)** — Pre-release security audit checklist.
- **Package READMEs** — Each package in `packages/` has its own README with API docs, usage examples, and architecture notes.

## Contributing

1. Read `AGENTS.md` in full before making changes.
2. Branch naming: `feat/TASK-{n}-description`, `fix/TASK-{n}-description`.
3. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
4. All PRs must pass CI: `pnpm typecheck && pnpm lint && pnpm test:coverage`.
5. No `any` types, no `console.log`, no secrets in code.
6. See the [Definition of Done](./AGENTS.md#11-definition-of-done) for the complete checklist.

## License

[MIT](./LICENSE)

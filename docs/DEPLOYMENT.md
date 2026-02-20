# Deployment Guide

This document covers deploying Bastion in production environments.

---

## Infrastructure Requirements

### Services

| Service                 | Purpose                                                 | Minimum Resources           |
| ----------------------- | ------------------------------------------------------- | --------------------------- |
| **PostgreSQL 17**       | Primary data store (users, tenants, tokens, audit logs) | 2 vCPU, 4 GB RAM, 20 GB SSD |
| **Valkey 8.x**          | Sessions, rate limiting, event bus, caching             | 1 vCPU, 2 GB RAM            |
| **OpenFGA**             | Fine-grained authorization engine                       | 1 vCPU, 1 GB RAM            |
| **Bastion auth-server** | Authentication API                                      | 1 vCPU, 512 MB RAM          |
| **Bastion admin-api**   | Admin management API                                    | 1 vCPU, 512 MB RAM          |

### Network

- All inter-service communication should use private networking (no public exposure).
- Only `auth-server` and `login-ui` need public-facing endpoints.
- TLS termination at the load balancer or reverse proxy.

---

## Docker Deployment

### Production Image

The repository includes a multi-stage `Dockerfile` at `docker/Dockerfile`:

```bash
# Build the production image
docker build -f docker/Dockerfile -t bastion:latest .

# Run
docker run -d \
  --name bastion-auth \
  -p 3000:3000 \
  --env-file .env \
  bastion:latest
```

The production image:

- Uses multi-stage builds to minimize image size (target: < 200 MB).
- Runs as a non-root user (`bastion`, UID 1001).
- Includes only production dependencies.
- Entry point: `node apps/auth-server/dist/server.js`.

### Docker Compose (Development Reference)

The `docker/docker-compose.yml` provides a complete local environment:

```bash
# Start all services
docker compose -f docker/docker-compose.yml up -d

# Services started:
# - postgres:17-alpine  (port 5432)
# - valkey:8-alpine     (port 6379)
# - openfga:latest      (port 8080)
```

For production, deploy each service independently with proper resource limits, persistent volumes, and health checks.

---

## Environment Configuration

All environment variables are validated at startup with Zod schemas. Missing required variables cause an immediate process exit with a descriptive error.

### Required Variables

```bash
# Database
DATABASE_URL=postgresql://user:password@host:5432/bastion
DATABASE_POOL_MIN=2
DATABASE_POOL_MAX=10

# Valkey
VALKEY_URL=redis://host:6379
VALKEY_KEY_PREFIX=bastion:

# Google OAuth (Social Sign-In via Arctic)
GOOGLE_CLIENT_ID=<google-oauth-client-id>
GOOGLE_CLIENT_SECRET=<google-oauth-client-secret>

# OpenFGA
OPENFGA_API_URL=http://openfga.internal:8080
OPENFGA_STORE_ID=<store-id>

# JWT
JWT_SIGNING_ALGORITHM=ES256
JWT_ACCESS_TOKEN_TTL=900
JWT_REFRESH_TOKEN_TTL=604800
JWT_ISSUER=https://auth.yourdomain.com

# Server
PORT=3000
HOST=0.0.0.0
NODE_ENV=production
LOG_LEVEL=info
CORS_ORIGINS=https://app.yourdomain.com
```

### Optional Variables

```bash
# Observability
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
OTEL_SERVICE_NAME=bastion-auth

# Secrets Management
INFISICAL_TOKEN=<token>
```

See `.env.example` for the complete template.

### Google OAuth Setup

To enable social sign-in, create OAuth 2.0 credentials in the [Google Cloud Console](https://console.cloud.google.com/):

1. Navigate to **APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID**.
2. Set the application type to **Web application**.
3. Add your auth-server callback URL to **Authorized redirect URIs**:
   `https://auth.yourdomain.com/api/v1/auth/social/callback`
4. Copy the **Client ID** and **Client Secret** into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Adding additional providers (GitHub, Microsoft, Discord) follows the same pattern using Arctic's built-in provider adapters.

---

## Database Setup

### Migrations

Run migrations before starting the auth-server:

```bash
# Using pnpm (from source)
pnpm --filter @bastion/auth-db migrate

# Or via the setup script
./scripts/setup.sh
```

Migrations are idempotent SQL files in `packages/auth-db/drizzle/migrations/`. They include:

1. `0001_initial_schema.sql` — Tables, indexes, foreign keys.
2. `0002_enable_rls.sql` — Row-Level Security policies for multi-tenant isolation.
3. `0003_performance_indexes.sql` — Additional indexes for query performance.

### RLS (Row-Level Security)

Bastion uses PostgreSQL RLS for tenant isolation. Every request sets `app.tenant_id` via `SET LOCAL` before executing queries. RLS policies ensure:

- Users can only see data belonging to their tenant.
- The `bastion_admin` PostgreSQL role can bypass RLS for administrative operations.

### Backups

- Use `pg_dump` or WAL-based continuous archiving.
- Ensure backup encryption at rest and in transit.
- Test restoration regularly.

---

## Health Checks

The auth-server exposes health check endpoints:

| Endpoint            | Purpose         | Checks                           |
| ------------------- | --------------- | -------------------------------- |
| `GET /health/live`  | Liveness probe  | Process is running               |
| `GET /health/ready` | Readiness probe | PostgreSQL + Valkey connectivity |

Configure your orchestrator (Kubernetes, ECS, Docker Swarm) to use these endpoints:

```yaml
# Kubernetes example
livenessProbe:
  httpGet:
    path: /health/live
    port: 3000
  initialDelaySeconds: 5
  periodSeconds: 10
readinessProbe:
  httpGet:
    path: /health/ready
    port: 3000
  initialDelaySeconds: 10
  periodSeconds: 5
```

---

## Reverse Proxy / Load Balancer

Bastion should sit behind a reverse proxy that handles:

1. **TLS termination** — Terminate HTTPS at the proxy; internal traffic can be HTTP if the network is trusted.
2. **Rate limiting** — Additional rate limiting at the edge (Bastion also implements application-level rate limiting).
3. **Request routing** — Route `/api/v1/auth/*` and `/api/v1/admin/*` to the appropriate service.
4. **WebSocket support** — Not required for core auth flows.

Example Nginx configuration:

```nginx
upstream bastion_auth {
    server auth-server:3000;
}

server {
    listen 443 ssl;
    server_name auth.yourdomain.com;

    ssl_certificate     /etc/ssl/cert.pem;
    ssl_certificate_key /etc/ssl/key.pem;

    location / {
        proxy_pass http://bastion_auth;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## Observability

### Logging

- Bastion uses Pino for structured JSON logging.
- Set `LOG_LEVEL=info` in production (`debug` generates high volume).
- Logs are written to stdout — use your platform's log aggregation (CloudWatch, Datadog, ELK).
- Sensitive fields (passwords, tokens, authorization headers) are automatically redacted.

### Tracing

- OpenTelemetry SDK 2.0 with auto-instrumentation for HTTP, PostgreSQL, and Valkey.
- Configure `OTEL_EXPORTER_OTLP_ENDPOINT` to point at your collector (Jaeger, Tempo, Datadog).
- Traces include request IDs, tenant IDs, and operation names.

### Metrics

- Request count, duration, and error rates are tracked per-route.
- Export to Prometheus or your preferred metrics backend via the OTel collector.

---

## Scaling Considerations

### Horizontal Scaling

- **auth-server** is stateless (sessions in Valkey, data in PostgreSQL) — scale horizontally behind a load balancer.
- **Valkey** can be deployed as a cluster or with read replicas for session-heavy workloads.
- **PostgreSQL** scaling depends on read/write patterns — connection pooling (PgBouncer) is recommended at scale.
- **OpenFGA** supports horizontal scaling with a shared PostgreSQL backend.

### Performance Budgets

| Operation          | Target (p99) | Alert Threshold |
| ------------------ | ------------ | --------------- |
| Token verification | < 5 ms       | > 10 ms         |
| Login (password)   | < 500 ms     | > 1000 ms       |
| Permission check   | < 10 ms      | > 50 ms         |
| Session lookup     | < 2 ms       | > 5 ms          |
| API cold start     | < 3 s        | > 5 s           |

---

## Security in Production

1. **Secrets** — Use a secrets manager (Infisical, Vault, AWS Secrets Manager). Never store secrets in environment files on disk.
2. **Network isolation** — PostgreSQL, Valkey, and OpenFGA should not be publicly accessible.
3. **TLS everywhere** — Even internal services should use TLS in zero-trust environments.
4. **Cookie domain** — Set the cookie domain to match your production domain.
5. **CORS origins** — Set `CORS_ORIGINS` to your exact frontend origin(s). No wildcards.
6. **Log retention** — Retain audit logs per your compliance requirements. Audit events are also published to the Valkey event bus.

See [SECURITY-MODEL.md](./SECURITY-MODEL.md) and [SECURITY-CHECKLIST.md](./SECURITY-CHECKLIST.md) for the complete security documentation.

---

## CI/CD

The repository includes GitHub Actions workflows:

- **`ci.yml`** — Runs on every push: typecheck, lint, unit tests, integration tests (with testcontainers), coverage gate enforcement.
- **`release.yml`** — Triggered on main branch: semantic versioning, changelog generation, Docker image build and push to GHCR.

### Pipeline Gates

| Gate                       | Threshold                  |
| -------------------------- | -------------------------- |
| TypeScript                 | Zero errors                |
| ESLint                     | Zero warnings, zero errors |
| Test coverage (statements) | >= 95%                     |
| Test coverage (branches)   | >= 93%                     |
| Test coverage (functions)  | >= 95%                     |
| Test coverage (lines)      | >= 95%                     |

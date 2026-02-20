# @bastion/auth-db

Database schemas, migrations, query builders, and connection management for the Bastion platform.

## Purpose

This package provides the complete data-access layer for Bastion, including:

- **Drizzle ORM table definitions** for all 13 tables (tenants, users, credentials, sessions, refresh tokens, auth codes, client apps, roles, permissions, role-permissions, user-roles, audit logs).
- **Connection management** — pool-based pg connection with health checks.
- **Tenant context** — RLS-compatible `withTenantContext()` wrapper for multi-tenant isolation.
- **Query builders** — typed CRUD helpers for every entity.
- **Migrations** — initial schema, RLS policies, and performance indexes.
- **Seed data** — deterministic dev/test seed.

## API

### Connection

```typescript
import { createDatabase, setTenantContext } from '@bastion/auth-db';

const { db, pool, healthCheck, disconnect } = createDatabase({
  connectionString: process.env.DATABASE_URL,
  poolMin: 2,
  poolMax: 10,
});

await healthCheck(); // SELECT 1
await disconnect(); // pool.end()
```

### Tenant Context (RLS)

```typescript
import { withTenantContext } from '@bastion/auth-db';

const result = await withTenantContext(pool, tenantId, async (db) => {
  return db.select().from(users);
});
```

### Query Builders

```typescript
import { findUserByEmail, insertUser } from '@bastion/auth-db';

const user = await findUserByEmail(db, tenantId, 'admin@acme.test');
const newUser = await insertUser(db, { email: '...', tenantId: '...', displayName: '...' });
```

### Schema

```typescript
import { tenants, users, sessions, refreshTokens } from '@bastion/auth-db';
```

## Configuration

| Variable            | Description                  | Default                                               |
| ------------------- | ---------------------------- | ----------------------------------------------------- |
| `DATABASE_URL`      | PostgreSQL connection string | `postgresql://bastion:bastion@localhost:5432/bastion` |
| `DATABASE_POOL_MIN` | Minimum pool connections     | `2`                                                   |
| `DATABASE_POOL_MAX` | Maximum pool connections     | `10`                                                  |

## Testing

```bash
pnpm --filter @bastion/auth-db test          # All tests
pnpm --filter @bastion/auth-db test:coverage  # With coverage
pnpm --filter @bastion/auth-db typecheck      # Type checking
pnpm --filter @bastion/auth-db lint           # Linting
```

## Architecture Decisions

- **Drizzle ORM** over Prisma for better TypeScript integration and SQL-like API.
- **Shared-schema multi-tenancy** with PostgreSQL RLS for tenant isolation.
- **`set_config('app.tenant_id', ...)`** GUC variable for RLS policy evaluation.
- **Parameterized queries only** — `setTenantContext` uses `$1` binding, never string interpolation.
- **UUID v4 primary keys** via `gen_random_uuid()` for all tables.

# @bastion/auth-types

Shared TypeScript types and Zod schemas for the Bastion platform.

## Purpose

This package provides all shared type definitions, Zod validation schemas, and constants used across the Bastion monorepo.

## API

- `UserId` — Branded type for user identifiers.
- `TenantId` — Branded type for tenant identifiers.
- `SessionId` — Branded type for session identifiers.

## Usage

```typescript
import type { UserId, TenantId } from '@bastion/auth-types';
```

## Testing

```bash
pnpm test
```

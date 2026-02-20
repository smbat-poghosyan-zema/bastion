# @bastion/auth-core

Core authentication primitives for Bastion. This package provides factory-based modules for token operations, password security, MFA, session management, and cryptographic key handling.

## Purpose

`@bastion/auth-core` is the shared security foundation used by Bastion services. It keeps authentication logic centralized and explicit through composable factory functions with strongly typed contracts.

## API

### `createKeyManager(config: KeyManagerConfig): KeyManager`

Creates an in-memory signing key manager with encrypted private key storage and rotation support.

```typescript
import { createKeyManager } from '@bastion/auth-core';
```

### `createSessionStore(config: SessionStoreConfig): SessionStore`

Creates a Valkey-backed session store with per-user session limits, TTL handling, and user session indexing.

```typescript
import { createSessionStore } from '@bastion/auth-core';
```

### `createPasswordService(deps?: PasswordServiceDeps): PasswordService`

Creates a password service that combines policy validation, optional breach checks, and Argon2id hashing/verification.

```typescript
import { createPasswordService } from '@bastion/auth-core';
```

### `createMFAService(deps: MFAServiceDeps): MFAService`

Creates an MFA service exposing TOTP, WebAuthn registration/authentication, and backup code operations.

```typescript
import { createMFAService } from '@bastion/auth-core';
```

### `createTokenService(config: TokenServiceConfig): TokenService`

Creates a token service for access tokens, ID tokens, refresh token helpers, DPoP, and JWKS generation.

```typescript
import { createTokenService } from '@bastion/auth-core';
```

### `createRefreshTokenFamily(familyId: string, tokenHash: string): Result<RefreshTokenFamily, InternalError>`

Creates a refresh-token family record used by rotation/reuse detection workflows.

```typescript
import { createRefreshTokenFamily } from '@bastion/auth-core';
```

## Usage

```typescript
import {
  createKeyManager,
  createMFAService,
  createPasswordService,
  createSessionStore,
  createTokenService,
} from '@bastion/auth-core';
```

## Configuration

This package does not read environment variables directly. Callers pass all runtime configuration through factory arguments.

Common required inputs:

- `createKeyManager`: `masterKey`, algorithm, optional key lifetime.
- `createSessionStore`: `ioredis` client, optional key prefix/session limits.
- `createPasswordService`: hashing, policy, and breach-check options.
- `createMFAService`: required WebAuthn config and optional TOTP/backup-code config.
- `createTokenService`: issuer and ES256 key pair.

## Testing

```bash
pnpm --filter @bastion/auth-core test
pnpm --filter @bastion/auth-core test:coverage
```

## Architecture Decisions

- Factory-first design keeps dependencies explicit and testable.
- All error-producing paths return typed `Result` values or domain errors from `@bastion/auth-types`.
- Cryptographic responsibilities are separated by concern (`crypto/`, `tokens/`, `mfa/`, `passwords/`, `sessions/`) and re-exported via `src/index.ts` for one import surface.

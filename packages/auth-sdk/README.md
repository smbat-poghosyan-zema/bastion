# @bastion/auth-sdk

## Purpose

Client SDK for applications consuming the Bastion authentication and authorization service. Provides a typed HTTP client for auth operations (sign-in, sign-up, token refresh, revocation, logout, user info) and middleware for Fastify and Express that verifies Bearer tokens using JWKS.

## API

### Client

```typescript
import { createBastionClient } from '@bastion/auth-sdk';

const client = createBastionClient({
  baseUrl: 'https://auth.example.com',
  tenantId: 'tenant-123',
});
```

**`createBastionClient(config: BastionClientConfig): BastionClient`**

Returns a client with the following methods:

| Method              | Signature                                                                    | Description                                      |
| ------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------ |
| `signIn`            | `(input: SignInInput) => Promise<TokenResponse>`                             | Authenticate with email/password                 |
| `signUp`            | `(input: SignUpInput) => Promise<TokenResponse>`                             | Register a new user                              |
| `refreshTokens`     | `(input: RefreshTokensInput) => Promise<TokenResponse>`                      | Exchange refresh token for new tokens            |
| `revokeToken`       | `(input: RevokeTokenInput) => Promise<void>`                                 | Revoke an access or refresh token                |
| `logout`            | `(input: LogoutInput) => Promise<void>`                                      | Log out (with optional refresh token revocation) |
| `getUserInfo`       | `(input: GetUserInfoInput) => Promise<UserInfoResponse>`                     | Fetch authenticated user profile                 |
| `verifyAccessToken` | `(token: string, config: VerifyAccessTokenConfig) => Promise<VerifiedToken>` | Verify a JWT locally via JWKS                    |

### Fastify Plugin

```typescript
import Fastify from 'fastify';
import { bastionAuthPlugin } from '@bastion/auth-sdk/fastify';

const app = Fastify();
await app.register(
  bastionAuthPlugin({
    jwksUrl: 'https://auth.example.com/.well-known/jwks.json',
    issuer: 'https://auth.example.com',
    audience: 'bastion-api',
  }),
);

// request.bastionUser is now available with the JWT payload
```

### Express Middleware

```typescript
import express from 'express';
import { bastionAuthMiddleware } from '@bastion/auth-sdk/express';

const app = express();
app.use(
  bastionAuthMiddleware({
    jwksUrl: 'https://auth.example.com/.well-known/jwks.json',
    issuer: 'https://auth.example.com',
    audience: 'bastion-api',
  }),
);

// req.bastionUser is now available with the JWT payload
```

### Error Handling

All SDK errors throw `BastionApiError` (extends `BastionError`):

```typescript
import { BastionApiError } from '@bastion/auth-sdk';

try {
  await client.signIn({ email: 'user@example.com', password: 'wrong' });
} catch (error) {
  if (error instanceof BastionApiError) {
    console.error(error.code); // 'AUTH_INVALID_CREDENTIALS'
    console.error(error.statusCode); // 401
    console.error(error.details); // validation details (if any)
    console.error(error.retryAfter); // seconds to wait (if rate limited)
  }
}
```

## Configuration

| Option     | Type                      | Required | Description                         |
| ---------- | ------------------------- | -------- | ----------------------------------- |
| `baseUrl`  | `string`                  | Yes      | Bastion auth server URL             |
| `tenantId` | `string`                  | Yes      | Tenant ID for multi-tenant requests |
| `fetch`    | `typeof globalThis.fetch` | No       | Custom fetch implementation         |

## Testing

```bash
# Run all tests
pnpm test

# Run unit tests
pnpm test:unit

# Run tests with coverage
pnpm test:coverage

# Type checking
pnpm typecheck
```

## Architecture Decisions

- **jose** for JWT verification: The approved token library for the Bastion platform, providing ES256 support and JWKS remote key set fetching.
- **Minimal framework interfaces**: Fastify and Express middleware use minimal interface contracts rather than importing full framework types, keeping them as optional peer dependencies.
- **Factory function pattern**: `createBastionClient` uses constructor injection via config, consistent with the rest of the Bastion codebase.
- **Custom fetch support**: Allows injecting a mock fetch for testing without needing to mock globals.

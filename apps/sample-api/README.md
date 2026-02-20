# @bastion/sample-api

A tiny Fastify sample API demonstrating how to integrate with Bastion's `bastionAuthPlugin` from `@bastion/auth-sdk/fastify`.

## Purpose

This app shows how a resource server protects its endpoints using JWT verification via the Bastion auth plugin. All routes require a valid Bearer token.

## API

### `GET /api/me`

Returns the authenticated user's JWT claims.

**Response:**

```json
{ "user": { "sub": "user-123", "iss": "https://auth.example.com", "..." : "..." } }
```

### `GET /api/notes`

Returns mock notes for the authenticated user.

**Response:**

```json
{
  "notes": [
    { "id": "note-1", "title": "First Note", "body": "Hello from Bastion sample API", "ownerId": "user-123" },
    { "id": "note-2", "title": "Second Note", "body": "This is a mock note", "ownerId": "user-123" }
  ]
}
```

## Configuration

| Variable        | Default                                      | Description                       |
| --------------- | -------------------------------------------- | --------------------------------- |
| `PORT`          | `4000`                                       | Server listening port             |
| `AUTH_SERVER_URL`| `http://localhost:3000`                      | Bastion auth server URL           |
| `JWKS_URL`      | `http://localhost:3000/.well-known/jwks.json`| JWKS endpoint for token verification |
| `JWT_ISSUER`    | *(required)*                                 | Expected JWT issuer claim         |
| `JWT_AUDIENCE`  | `bastion-api`                                | Expected JWT audience claim       |

## Testing

```bash
pnpm --filter @bastion/sample-api test
```

## Development

```bash
pnpm --filter @bastion/sample-api dev
```

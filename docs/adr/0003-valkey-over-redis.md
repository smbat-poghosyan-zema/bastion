# ADR-0003: Use Valkey over Redis

## Status

Accepted

## Context

Bastion needs an in-memory data store for:

- **Session storage** — Fast lookups (< 2 ms p99) with automatic TTL expiration.
- **Event bus** — Pub/sub or stream-based event delivery for audit events and cross-service communication.
- **Rate limiting** — Atomic counters with sliding window expiration.
- **Caching** — Tenant metadata, JWKS keys, and other frequently-accessed data.

Options considered:

1. **Redis (BSL-licensed)** — The de facto standard. However, since March 2024, Redis is no longer open source — it uses the Business Source License (BSL 1.1), which restricts commercial use in competing products.
2. **Valkey** — A Linux Foundation fork of Redis 7.2, fully open source (BSD-3-Clause). Led by former Redis core contributors and backed by AWS, Google, Oracle, and Ericsson. Wire-compatible with Redis.
3. **KeyDB** — Multi-threaded Redis fork. Less community traction and uncertain long-term governance.
4. **Dragonfly** — High-performance in-memory store. Not wire-compatible with Redis client libraries, requiring code changes.

## Decision

Use **Valkey 8.x** as the in-memory data store, accessed via the `ioredis` client library.

Valkey is wire-compatible with Redis, so the existing `ioredis` library works without modification. This means:

- No code changes if the organization later switches between Valkey and Redis.
- All Redis ecosystem tooling (monitoring, CLI, GUIs) works with Valkey.
- Valkey Streams are used for the event bus (`@bastion/auth-events`).

## Consequences

**Easier:**

- No licensing concerns for self-hosted or commercial deployments.
- Drop-in replacement — all Redis client libraries, documentation, and patterns apply.
- Linux Foundation governance ensures open-source sustainability.
- Valkey 8.x includes performance improvements over Redis 7.2.

**Harder:**

- Valkey is newer than Redis — some edge-case bugs may not yet be discovered.
- Some Redis-specific features (Redis Stack modules like RediSearch, RedisJSON) are not available in Valkey.
- Documentation and Stack Overflow answers still reference "Redis" — developers must mentally translate.
- Cloud managed offerings for Valkey are less mature than Redis (though AWS ElastiCache supports Valkey).

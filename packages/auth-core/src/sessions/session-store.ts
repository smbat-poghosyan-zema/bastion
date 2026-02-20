import { ok, err, NotFoundError, InternalError } from '@bastion/auth-types';

import { generateId } from '../crypto/random.js';

import type { Result } from '@bastion/auth-types';
import type { Session, CreateSession } from '@bastion/auth-types';
import type { Redis } from 'ioredis';

/** Configuration for the session store. */
export interface SessionStoreConfig {
  /** Valkey/Redis client instance. */
  readonly redis: Redis;
  /** Key prefix for session keys in Valkey (default: "bastion:session:"). */
  readonly keyPrefix?: string;
  /** Maximum number of concurrent sessions per user (default: 5). */
  readonly maxPerUser?: number;
  /** Default session TTL in seconds (default: 86400 = 24 hours). */
  readonly defaultTtlSeconds?: number;
}

/** Public interface returned by createSessionStore. */
export interface SessionStore {
  /**
   * Creates a new session for a user. If the user already has the maximum number
   * of sessions, the oldest session is evicted.
   *
   * @param data - Session data (userId, tenantId, ipAddress, userAgent, expiresAt)
   * @returns The created Session on success, or an InternalError on failure
   */
  create(data: CreateSession): Promise<Result<Session, InternalError>>;

  /**
   * Retrieves a session by its ID.
   *
   * @param sessionId - The session identifier
   * @returns The Session if found, or a NotFoundError
   */
  get(sessionId: string): Promise<Result<Session, NotFoundError>>;

  /**
   * Updates the lastActiveAt timestamp and optionally the expiresAt of a session.
   *
   * @param sessionId - The session identifier
   * @returns The updated Session, or a NotFoundError if not found
   */
  touch(sessionId: string): Promise<Result<Session, NotFoundError>>;

  /**
   * Deletes a session by its ID.
   *
   * @param sessionId - The session identifier
   * @returns true if the session was deleted, or a NotFoundError
   */
  destroy(sessionId: string): Promise<Result<true, NotFoundError>>;

  /**
   * Deletes all sessions for a given user in a tenant.
   *
   * @param userId - The user identifier
   * @param tenantId - The tenant identifier
   * @returns The number of sessions destroyed
   */
  destroyAllForUser(userId: string, tenantId: string): Promise<Result<number, InternalError>>;

  /**
   * Lists all active sessions for a user in a tenant.
   *
   * @param userId - The user identifier
   * @param tenantId - The tenant identifier
   * @returns An array of Sessions
   */
  listForUser(userId: string, tenantId: string): Promise<Result<Session[], InternalError>>;
}

/** Default configuration values. */
const DEFAULT_KEY_PREFIX = 'bastion:session:';
const DEFAULT_MAX_PER_USER = 5;
const DEFAULT_TTL_SECONDS = 86400;

/**
 * Builds the Valkey key for a session.
 *
 * @param prefix - Key prefix
 * @param sessionId - Session identifier
 * @returns The full Valkey key
 */
function sessionKey(prefix: string, sessionId: string): string {
  return `${prefix}${sessionId}`;
}

/**
 * Builds the Valkey key for a user's session set.
 *
 * @param prefix - Key prefix
 * @param userId - User identifier
 * @param tenantId - Tenant identifier
 * @returns The full Valkey key for the user's session index
 */
function userSessionsKey(prefix: string, userId: string, tenantId: string): string {
  return `${prefix}user:${tenantId}:${userId}`;
}

/**
 * Serializes a Session to a JSON string for Valkey storage.
 *
 * @param session - The session to serialize
 * @returns JSON string
 */
function serialize(session: Session): string {
  return JSON.stringify({
    ...session,
    expiresAt: session.expiresAt.toISOString(),
    createdAt: session.createdAt.toISOString(),
    lastActiveAt: session.lastActiveAt.toISOString(),
  });
}

/**
 * Deserializes a JSON string from Valkey into a Session object.
 *
 * @param data - JSON string
 * @returns A Session object
 */
function deserialize(data: string): Session {
  const parsed = JSON.parse(data) as Record<string, unknown>;
  return {
    id: parsed['id'] as string,
    userId: parsed['userId'] as string,
    tenantId: parsed['tenantId'] as string,
    ipAddress: parsed['ipAddress'] as string,
    userAgent: parsed['userAgent'] as string,
    expiresAt: new Date(parsed['expiresAt'] as string),
    createdAt: new Date(parsed['createdAt'] as string),
    lastActiveAt: new Date(parsed['lastActiveAt'] as string),
  };
}

/**
 * Creates a Valkey-backed session store with per-user session limits.
 *
 * @param config - Session store configuration
 * @returns A SessionStore instance
 */
export function createSessionStore(config: SessionStoreConfig): SessionStore {
  const {
    redis,
    keyPrefix = DEFAULT_KEY_PREFIX,
    maxPerUser = DEFAULT_MAX_PER_USER,
    defaultTtlSeconds = DEFAULT_TTL_SECONDS,
  } = config;

  async function create(data: CreateSession): Promise<Result<Session, InternalError>> {
    try {
      const now = new Date();
      const session: Session = {
        id: generateId(),
        userId: data.userId,
        tenantId: data.tenantId,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
        expiresAt: data.expiresAt,
        createdAt: now,
        lastActiveAt: now,
      };

      const ttl = Math.max(
        1,
        Math.floor((session.expiresAt.getTime() - now.getTime()) / 1000) || defaultTtlSeconds,
      );

      const sKey = sessionKey(keyPrefix, session.id);
      const uKey = userSessionsKey(keyPrefix, session.userId, session.tenantId);

      // Store the session with TTL
      await redis.set(sKey, serialize(session), 'EX', ttl);

      // Add to user's session set (scored by creation time for eviction ordering)
      await redis.zadd(uKey, session.createdAt.getTime(), session.id);

      // Enforce maxPerUser by evicting oldest sessions
      const sessionCount = await redis.zcard(uKey);
      if (sessionCount > maxPerUser) {
        const toEvict = await redis.zrange(uKey, 0, sessionCount - maxPerUser - 1);
        for (const evictId of toEvict) {
          await redis.del(sessionKey(keyPrefix, evictId));
          await redis.zrem(uKey, evictId);
        }
      }

      return ok(session);
    } catch (error) {
      return err(
        new InternalError('Failed to create session', 'SESSION_CREATE_FAILED', {
          userId: data.userId,
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  async function get(sessionId: string): Promise<Result<Session, NotFoundError>> {
    const data = await redis.get(sessionKey(keyPrefix, sessionId));
    if (data === null) {
      return err(new NotFoundError('Session not found', 'SESSION_NOT_FOUND', { sessionId }));
    }
    return ok(deserialize(data));
  }

  async function touch(sessionId: string): Promise<Result<Session, NotFoundError>> {
    const sKey = sessionKey(keyPrefix, sessionId);
    const data = await redis.get(sKey);
    if (data === null) {
      return err(new NotFoundError('Session not found', 'SESSION_NOT_FOUND', { sessionId }));
    }

    const session = deserialize(data);
    const updated: Session = { ...session, lastActiveAt: new Date() };

    const remainingTtl = await redis.ttl(sKey);
    if (remainingTtl > 0) {
      await redis.set(sKey, serialize(updated), 'EX', remainingTtl);
    } else {
      await redis.set(sKey, serialize(updated));
    }

    return ok(updated);
  }

  async function destroy(sessionId: string): Promise<Result<true, NotFoundError>> {
    const sKey = sessionKey(keyPrefix, sessionId);
    const data = await redis.get(sKey);
    if (data === null) {
      return err(new NotFoundError('Session not found', 'SESSION_NOT_FOUND', { sessionId }));
    }

    const session = deserialize(data);
    const uKey = userSessionsKey(keyPrefix, session.userId, session.tenantId);

    await redis.del(sKey);
    await redis.zrem(uKey, sessionId);

    return ok(true as const);
  }

  async function destroyAllForUser(
    userId: string,
    tenantId: string,
  ): Promise<Result<number, InternalError>> {
    try {
      const uKey = userSessionsKey(keyPrefix, userId, tenantId);
      const sessionIds = await redis.zrange(uKey, 0, -1);

      if (sessionIds.length === 0) {
        return ok(0);
      }

      const pipeline = redis.pipeline();
      for (const sid of sessionIds) {
        pipeline.del(sessionKey(keyPrefix, sid));
      }
      pipeline.del(uKey);
      await pipeline.exec();

      return ok(sessionIds.length);
    } catch (error) {
      return err(
        new InternalError('Failed to destroy user sessions', 'SESSION_DESTROY_ALL_FAILED', {
          userId,
          tenantId,
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  async function listForUser(
    userId: string,
    tenantId: string,
  ): Promise<Result<Session[], InternalError>> {
    try {
      const uKey = userSessionsKey(keyPrefix, userId, tenantId);
      const sessionIds = await redis.zrange(uKey, 0, -1);

      if (sessionIds.length === 0) {
        return ok([]);
      }

      const pipeline = redis.pipeline();
      for (const sid of sessionIds) {
        pipeline.get(sessionKey(keyPrefix, sid));
      }
      const results = await pipeline.exec();

      const sessions: Session[] = [];
      const expiredIds: string[] = [];

      if (results !== null) {
        for (let i = 0; i < results.length; i++) {
          const result = results[i];
          const sid = sessionIds[i];
          if (result !== undefined && sid !== undefined) {
            const [redisErr, data] = result;
            if (redisErr === null && typeof data === 'string') {
              sessions.push(deserialize(data));
            } else if (redisErr === null && data === null) {
              // Session key expired but still in the set — clean up
              expiredIds.push(sid);
            }
          }
        }
      }

      // Clean up stale references
      if (expiredIds.length > 0) {
        const cleanupPipeline = redis.pipeline();
        for (const sid of expiredIds) {
          cleanupPipeline.zrem(uKey, sid);
        }
        await cleanupPipeline.exec();
      }

      return ok(sessions);
    } catch (error) {
      return err(
        new InternalError('Failed to list user sessions', 'SESSION_LIST_FAILED', {
          userId,
          tenantId,
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  return {
    create,
    get,
    touch,
    destroy,
    destroyAllForUser,
    listForUser,
  };
}

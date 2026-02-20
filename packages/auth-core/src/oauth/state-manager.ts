import { ok, err, InternalError, OAUTH_STATE_TTL_SECONDS } from '@bastion/auth-types';

import type { Result } from '@bastion/auth-types';
import type { Redis } from 'ioredis';

/** Data stored alongside an OAuth state entry. */
export interface OAuthStateData {
  /** PKCE code verifier for the authorization request. */
  readonly codeVerifier: string;
  /** OAuth nonce for ID token validation. */
  readonly nonce: string;
  /** The tenant ID this social auth request belongs to. */
  readonly tenantId: string;
  /** The social provider being used (e.g. 'google'). */
  readonly provider: string;
  /** Client IP for session tracking. */
  readonly ipAddress: string;
  /** Client user agent for session tracking. */
  readonly userAgent: string;
  /** Optional redirect URI override. */
  readonly redirectUri?: string;
}

/** Configuration for the OAuth state manager. */
export interface StateManagerConfig {
  /** Valkey/Redis client instance. */
  readonly redis: Redis;
  /** Key prefix for OAuth state entries (default: "bastion:oauth-state:"). */
  readonly keyPrefix?: string;
  /** TTL in seconds for state entries (default: OAUTH_STATE_TTL_SECONDS). */
  readonly ttlSeconds?: number;
}

/** Public interface for the OAuth state manager. */
export interface OAuthStateManager {
  /**
   * Creates a new OAuth state entry in Valkey and returns the state string.
   * @param data - The data to store with the state.
   * @returns The generated state string.
   */
  readonly create: (data: OAuthStateData) => Promise<Result<string, InternalError>>;

  /**
   * Consumes an OAuth state entry (single-use). Returns the stored data
   * and deletes the entry atomically.
   * @param state - The state string to consume.
   * @returns The stored data, or null if the state was not found or already consumed.
   */
  readonly consume: (state: string) => Promise<Result<OAuthStateData | null, InternalError>>;
}

/** Default key prefix for OAuth state entries. */
const DEFAULT_KEY_PREFIX = 'bastion:oauth-state:';

/**
 * Creates a Valkey-backed OAuth state manager with single-use consumption.
 * @param config - State manager configuration.
 * @returns An OAuthStateManager instance.
 */
export function createOAuthStateManager(config: StateManagerConfig): OAuthStateManager {
  const {
    redis,
    keyPrefix = DEFAULT_KEY_PREFIX,
    ttlSeconds = OAUTH_STATE_TTL_SECONDS,
  } = config;

  function stateKey(state: string): string {
    return `${keyPrefix}${state}`;
  }

  async function create(data: OAuthStateData): Promise<Result<string, InternalError>> {
    try {
      const { randomUUID } = await import('node:crypto');
      const state = randomUUID();
      const key = stateKey(state);

      await redis.set(key, JSON.stringify(data), 'EX', ttlSeconds);

      return ok(state);
    } catch (error) {
      return err(
        new InternalError('Failed to create OAuth state', 'OAUTH_STATE_CREATE_FAILED', {
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  async function consume(
    state: string,
  ): Promise<Result<OAuthStateData | null, InternalError>> {
    try {
      const key = stateKey(state);

      // WHY: GETDEL is atomic — retrieves and deletes in one operation,
      // preventing replay attacks where the same state is used twice.
      const raw = await redis.getdel(key);

      if (raw === null) {
        return ok(null);
      }

      // SAFETY: Data was serialized by `create()` with JSON.stringify(OAuthStateData).
      // The shape is trusted because only this module writes to these keys.
      const data = JSON.parse(raw) as OAuthStateData;
      return ok(data);
    } catch (error) {
      return err(
        new InternalError('Failed to consume OAuth state', 'OAUTH_STATE_CONSUME_FAILED', {
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  return {
    create,
    consume,
  };
}

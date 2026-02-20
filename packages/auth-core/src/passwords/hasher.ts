import { InternalError } from '@bastion/auth-types';
import { ok, err } from '@bastion/auth-types';
import * as argon2 from 'argon2';

import type { Result } from '@bastion/auth-types';

/** Configuration for Argon2id password hashing. */
export interface HasherConfig {
  /** Memory cost in KiB (default: 65536 = 64MB). */
  readonly memoryCost: number;
  /** Number of iterations (default: 3). */
  readonly timeCost: number;
  /** Degree of parallelism (default: 4). */
  readonly parallelism: number;
}

/** Default Argon2id parameters following OWASP recommendations. */
const DEFAULT_HASHER_CONFIG: HasherConfig = {
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
} as const;

/**
 * Hashes a plaintext password using Argon2id.
 *
 * @param password - The plaintext password to hash
 * @param config - Optional Argon2id configuration overrides
 * @returns Result containing the hashed password string or an error
 */
export async function hashPassword(
  password: string,
  config: HasherConfig = DEFAULT_HASHER_CONFIG,
): Promise<Result<string, InternalError>> {
  try {
    const hash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: config.memoryCost,
      timeCost: config.timeCost,
      parallelism: config.parallelism,
    });
    return ok(hash);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown hashing error';
    return err(new InternalError(`Password hashing failed: ${message}`, 'PASSWORD_HASH_FAILED'));
  }
}

/**
 * Verifies a plaintext password against an Argon2id hash.
 *
 * @param hash - The stored Argon2id hash
 * @param password - The plaintext password to verify
 * @returns Result containing true if the password matches, false otherwise, or an error
 */
export async function verifyPassword(
  hash: string,
  password: string,
): Promise<Result<boolean, InternalError>> {
  try {
    const matches = await argon2.verify(hash, password);
    return ok(matches);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown verification error';
    return err(
      new InternalError(`Password verification failed: ${message}`, 'PASSWORD_VERIFY_FAILED'),
    );
  }
}

/**
 * Checks whether a stored hash needs to be rehashed with updated parameters.
 *
 * @param hash - The stored Argon2id hash to inspect
 * @param config - The current desired hashing configuration
 * @returns true if the hash should be rehashed, false otherwise
 */
export function needsRehash(hash: string, config: HasherConfig = DEFAULT_HASHER_CONFIG): boolean {
  return argon2.needsRehash(hash, {
    memoryCost: config.memoryCost,
    timeCost: config.timeCost,
    parallelism: config.parallelism,
  });
}

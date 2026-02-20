import { randomBytes, createHash } from 'node:crypto';

import { ok, err } from '@bastion/auth-types';
import { AuthenticationError, InternalError, TOKEN_DEFAULTS } from '@bastion/auth-types';

import type { Result } from '@bastion/auth-types';

/** A generated refresh token with its raw value and hash. */
export interface RefreshTokenPair {
  readonly token: string;
  readonly hash: string;
}

/** Represents a refresh token family for rotation tracking. */
export interface RefreshTokenFamily {
  readonly familyId: string;
  readonly currentHash: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

/** Result of refresh token reuse validation. */
export interface ReuseValidationResult {
  readonly isValid: boolean;
  readonly familyCompromised: boolean;
}

/**
 * Generates a cryptographically random refresh token of 64 bytes (hex-encoded).
 *
 * @returns Result containing the token string and its SHA-256 hash, or an InternalError
 */
export function generateRefreshToken(): Result<RefreshTokenPair, InternalError> {
  try {
    const buffer = randomBytes(TOKEN_DEFAULTS.refreshToken.length);
    const token = buffer.toString('hex');
    const hash = hashRefreshToken(token);
    return ok({ token, hash });
  } catch (cause) {
    return err(
      new InternalError('Failed to generate refresh token', 'TOKEN_GENERATE_FAILED', {
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

/**
 * Computes the SHA-256 hash of a refresh token for secure storage.
 * Only the hash should be persisted — never the raw token.
 *
 * @param token - The raw refresh token string
 * @returns The hex-encoded SHA-256 hash
 */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Creates a new refresh token family for rotation tracking.
 * A family groups all rotated tokens from the same original grant.
 *
 * @param familyId - Unique identifier for this token family
 * @param tokenHash - Hash of the initial token in the family
 * @returns Result containing the family record or an InternalError
 */
export function createRefreshTokenFamily(
  familyId: string,
  tokenHash: string,
): Result<RefreshTokenFamily, InternalError> {
  try {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    return ok({
      familyId,
      currentHash: tokenHash,
      createdAt: now,
      expiresAt,
    });
  } catch (cause) {
    return err(
      new InternalError('Failed to create refresh token family', 'TOKEN_FAMILY_CREATE_FAILED', {
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

/**
 * Validates whether a refresh token reuse indicates a compromised family.
 * If the presented hash does not match the current hash, the family is compromised
 * (a previously rotated token was replayed).
 *
 * @param presentedHash - Hash of the token being presented for rotation
 * @param family - The token family to validate against
 * @returns Result containing the validation result or an AuthenticationError
 */
export function validateRefreshTokenReuse(
  presentedHash: string,
  family: RefreshTokenFamily,
): Result<ReuseValidationResult, AuthenticationError> {
  const now = new Date();

  if (now > family.expiresAt) {
    return err(
      new AuthenticationError('Refresh token family expired', 'TOKEN_FAMILY_EXPIRED', {
        familyId: family.familyId,
      }),
    );
  }

  if (presentedHash === family.currentHash) {
    return ok({ isValid: true, familyCompromised: false });
  }

  // SECURITY: A non-current hash means a previously rotated token was reused.
  // The entire family must be revoked to prevent token theft.
  return ok({ isValid: false, familyCompromised: true });
}

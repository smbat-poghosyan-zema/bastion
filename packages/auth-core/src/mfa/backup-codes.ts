import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { ok, err, AuthenticationError, InternalError } from '@bastion/auth-types';

import type { Result } from '@bastion/auth-types';

/** Configuration for backup code generation. */
export interface BackupCodesConfig {
  /** Number of backup codes to generate (default: 10). */
  readonly count: number;
  /** Length of each code in bytes before hex encoding (default: 4, produces 8-char codes). */
  readonly codeLength: number;
}

const DEFAULT_BACKUP_CODES_CONFIG: BackupCodesConfig = {
  count: 10,
  codeLength: 4,
} as const;

/** A set of generated backup codes. */
export interface BackupCodesResult {
  /** The plaintext codes to display to the user once. */
  readonly plaintextCodes: readonly string[];
  /** SHA-256 hashes of the codes for secure storage. */
  readonly hashedCodes: readonly string[];
}

/**
 * Formats a hex string into a human-readable backup code with a dash separator.
 *
 * @param hex - The hex string to format
 * @returns Formatted code (e.g., "a1b2-c3d4")
 */
function formatCode(hex: string): string {
  const mid = Math.floor(hex.length / 2);
  return `${hex.substring(0, mid)}-${hex.substring(mid)}`;
}

/**
 * Hashes a backup code using SHA-256 for secure storage.
 *
 * @param code - The plaintext backup code (with or without dash)
 * @returns The hex-encoded SHA-256 hash
 */
function hashCode(code: string): string {
  return createHash('sha256').update(code.replace(/-/g, '')).digest('hex');
}

/**
 * Generates a set of cryptographically random backup codes.
 *
 * Each code is formatted as a dash-separated hex string (e.g., "a1b2-c3d4").
 * Both plaintext codes (for the user) and their SHA-256 hashes (for storage) are returned.
 *
 * @param config - Optional configuration overrides
 * @returns Result containing the plaintext codes and their hashes
 */
export function generateBackupCodes(
  config: BackupCodesConfig = DEFAULT_BACKUP_CODES_CONFIG,
): Result<BackupCodesResult, InternalError> {
  try {
    const plaintextCodes: string[] = [];
    const hashedCodes: string[] = [];

    for (let i = 0; i < config.count; i++) {
      const hex = randomBytes(config.codeLength).toString('hex');
      const code = formatCode(hex);
      plaintextCodes.push(code);
      hashedCodes.push(hashCode(code));
    }

    return ok({ plaintextCodes, hashedCodes });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return err(
      new InternalError(
        `Backup code generation failed: ${message}`,
        'BACKUP_CODES_GENERATE_FAILED',
      ),
    );
  }
}

/**
 * Verifies a backup code against a list of stored hashes.
 *
 * Uses timing-safe comparison to prevent timing attacks. If the code matches,
 * returns the index of the matched hash so it can be marked as used.
 *
 * @param code - The plaintext backup code entered by the user
 * @param storedHashes - Array of SHA-256 hashes of unused backup codes
 * @returns Result containing the index of the matched code, or an AuthenticationError if no match
 */
export function verifyBackupCode(
  code: string,
  storedHashes: readonly string[],
): Result<number, AuthenticationError> {
  const inputHash = hashCode(code);
  const inputBuffer = Buffer.from(inputHash, 'hex');

  for (let i = 0; i < storedHashes.length; i++) {
    const storedHash = storedHashes[i];
    if (storedHash === undefined) {
      continue;
    }
    const storedBuffer = Buffer.from(storedHash, 'hex');

    if (inputBuffer.length === storedBuffer.length && timingSafeEqual(inputBuffer, storedBuffer)) {
      return ok(i);
    }
  }

  return err(new AuthenticationError('Invalid backup code', 'MFA_BACKUP_CODE_INVALID'));
}

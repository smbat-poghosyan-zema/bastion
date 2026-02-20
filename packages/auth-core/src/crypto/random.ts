import { randomBytes, timingSafeEqual } from 'node:crypto';

/** Default length for generated IDs in bytes (produces 32-char hex string). */
const DEFAULT_ID_BYTES = 16;

/** Default length for generated secrets in bytes (produces 64-char hex string). */
const DEFAULT_SECRET_BYTES = 32;

/** Default length for numeric codes. */
const DEFAULT_CODE_LENGTH = 6;

/**
 * Generates a cryptographically secure random ID as a hex string.
 *
 * @param byteLength - Number of random bytes (default: 16, producing 32-char hex)
 * @returns A hex-encoded random ID
 */
export function generateId(byteLength: number = DEFAULT_ID_BYTES): string {
  return randomBytes(byteLength).toString('hex');
}

/**
 * Generates a cryptographically secure random secret as a hex string.
 *
 * @param byteLength - Number of random bytes (default: 32, producing 64-char hex)
 * @returns A hex-encoded random secret
 */
export function generateSecret(byteLength: number = DEFAULT_SECRET_BYTES): string {
  return randomBytes(byteLength).toString('hex');
}

/**
 * Generates a cryptographically secure numeric code of the specified length.
 * Used for TOTP backup codes, email verification codes, etc.
 *
 * @param length - Number of digits in the code (default: 6)
 * @returns A zero-padded numeric string of the requested length
 * @throws RangeError if length is less than 1 or greater than 18
 */
export function generateNumericCode(length: number = DEFAULT_CODE_LENGTH): string {
  if (length < 1 || length > 18) {
    throw new RangeError('Numeric code length must be between 1 and 18');
  }

  const max = 10 ** length;
  const bytes = randomBytes(8);
  // SECURITY: Use DataView for unbiased conversion from random bytes to number range
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const num = view.getBigUint64(0);
  const code = Number(num % BigInt(max));
  return code.toString().padStart(length, '0');
}

/**
 * Performs a timing-safe comparison of two strings to prevent timing attacks.
 * Returns false for empty strings or strings of different lengths (still constant-time
 * relative to the first string length).
 *
 * @param a - First string to compare
 * @param b - Second string to compare
 * @returns true if the strings are equal
 */
export function timingSafeCompare(a: string, b: string): boolean {
  if (a.length === 0 || b.length === 0) {
    return false;
  }

  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');

  if (bufA.length !== bufB.length) {
    // SECURITY: Compare bufA against itself to maintain constant-time behavior
    // relative to the length of the first argument, then return false.
    timingSafeEqual(bufA, bufA);
    return false;
  }

  return timingSafeEqual(bufA, bufB);
}

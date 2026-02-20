import { TOTP_ISSUER, ok, err, InternalError } from '@bastion/auth-types';
import * as OTPAuth from 'otpauth';

import type { Result } from '@bastion/auth-types';

/** Configuration for TOTP generation and verification. */
export interface TOTPConfig {
  /** Issuer name displayed in authenticator apps (default: TOTP_ISSUER). */
  readonly issuer: string;
  /** Number of digits in the OTP code (default: 6). */
  readonly digits: number;
  /** Time period in seconds for code validity (default: 30). */
  readonly period: number;
  /** Hash algorithm (default: SHA1, standard for most authenticator apps). */
  readonly algorithm: 'SHA1' | 'SHA256' | 'SHA512';
  /** Number of time windows to check before and after current time (default: 1). */
  readonly window: number;
}

const DEFAULT_TOTP_CONFIG: TOTPConfig = {
  issuer: TOTP_ISSUER,
  digits: 6,
  period: 30,
  algorithm: 'SHA1',
  window: 1,
} as const;

/** Result of generating a new TOTP secret. */
export interface TOTPSecret {
  /** Base32-encoded secret key. */
  readonly secret: string;
  /** URI for QR code generation (otpauth:// format). */
  readonly uri: string;
}

/**
 * Generates a new TOTP secret and corresponding otpauth URI for enrollment.
 *
 * @param accountName - The user's account identifier (typically email)
 * @param config - Optional TOTP configuration overrides
 * @returns Result containing the TOTP secret and URI
 */
export function generateTOTPSecret(
  accountName: string,
  config: TOTPConfig = DEFAULT_TOTP_CONFIG,
): Result<TOTPSecret, InternalError> {
  try {
    const totp = new OTPAuth.TOTP({
      issuer: config.issuer,
      label: accountName,
      algorithm: config.algorithm,
      digits: config.digits,
      period: config.period,
    });

    return ok({
      secret: totp.secret.base32,
      uri: totp.toString(),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return err(
      new InternalError(`TOTP secret generation failed: ${message}`, 'TOTP_GENERATE_FAILED'),
    );
  }
}

/**
 * Verifies a TOTP code against a stored secret.
 *
 * @param token - The 6-digit code from the authenticator app
 * @param secret - The Base32-encoded secret key
 * @param config - Optional TOTP configuration overrides
 * @returns Result containing true if the code is valid, false otherwise
 */
export function verifyTOTP(
  token: string,
  secret: string,
  config: TOTPConfig = DEFAULT_TOTP_CONFIG,
): Result<boolean, InternalError> {
  try {
    const totp = new OTPAuth.TOTP({
      issuer: config.issuer,
      algorithm: config.algorithm,
      digits: config.digits,
      period: config.period,
      secret: OTPAuth.Secret.fromBase32(secret),
    });

    const delta = totp.validate({ token, window: config.window });
    return ok(delta !== null);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return err(new InternalError(`TOTP verification failed: ${message}`, 'TOTP_VERIFY_FAILED'));
  }
}

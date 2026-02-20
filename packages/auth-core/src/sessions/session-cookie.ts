import { createHmac } from 'node:crypto';

import { ok, err, AuthenticationError } from '@bastion/auth-types';
import { SESSION_COOKIE_NAME, COOKIE_DEFAULTS } from '@bastion/auth-types';

import { timingSafeCompare } from '../crypto/random.js';

import type { Result } from '@bastion/auth-types';

/** Options for the session cookie. */
export interface SessionCookieOptions {
  readonly name: string;
  readonly httpOnly: boolean;
  readonly secure: boolean;
  readonly sameSite: 'strict' | 'lax' | 'none';
  readonly path: string;
  readonly maxAge: number;
  readonly domain?: string;
}

/** Separator between the session ID and its HMAC signature. */
const SIGNATURE_SEPARATOR = '.';

/**
 * Signs a session ID with an HMAC-SHA256 signature to prevent tampering.
 *
 * @param sessionId - The session ID to sign
 * @param secret - The HMAC signing secret
 * @returns The signed session ID in the format "sessionId.signature"
 */
export function signSessionId(sessionId: string, secret: string): string {
  const signature = createHmac('sha256', secret).update(sessionId).digest('base64url');
  return `${sessionId}${SIGNATURE_SEPARATOR}${signature}`;
}

/**
 * Parses and verifies a signed session ID. Returns the original session ID if
 * the signature is valid.
 *
 * @param signedValue - The signed session cookie value
 * @param secret - The HMAC signing secret used during signing
 * @returns The verified session ID, or an AuthenticationError if invalid
 */
export function parseSignedSessionId(
  signedValue: string,
  secret: string,
): Result<string, AuthenticationError> {
  const separatorIndex = signedValue.lastIndexOf(SIGNATURE_SEPARATOR);
  if (separatorIndex === -1) {
    return err(new AuthenticationError('Invalid session cookie format', 'SESSION_COOKIE_INVALID'));
  }

  const sessionId = signedValue.substring(0, separatorIndex);
  const providedSignature = signedValue.substring(separatorIndex + 1);

  if (sessionId.length === 0 || providedSignature.length === 0) {
    return err(new AuthenticationError('Invalid session cookie format', 'SESSION_COOKIE_INVALID'));
  }

  const expectedSignature = createHmac('sha256', secret).update(sessionId).digest('base64url');

  if (!timingSafeCompare(providedSignature, expectedSignature)) {
    return err(
      new AuthenticationError('Session cookie signature mismatch', 'SESSION_COOKIE_TAMPERED'),
    );
  }

  return ok(sessionId);
}

/**
 * Returns the session cookie configuration options, using secure defaults
 * from the platform constants.
 *
 * @param domain - Optional domain for the cookie
 * @returns Session cookie options
 */
export function getSessionCookieOptions(domain?: string): SessionCookieOptions {
  const options: SessionCookieOptions = {
    name: SESSION_COOKIE_NAME,
    httpOnly: COOKIE_DEFAULTS.httpOnly,
    secure: COOKIE_DEFAULTS.secure,
    sameSite: COOKIE_DEFAULTS.sameSite,
    path: COOKIE_DEFAULTS.path,
    maxAge: COOKIE_DEFAULTS.maxAge,
    ...(domain !== undefined ? { domain } : {}),
  };
  return options;
}

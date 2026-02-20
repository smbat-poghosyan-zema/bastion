import { createHash } from 'node:crypto';

import { InternalError, ok, err } from '@bastion/auth-types';

import type { Result } from '@bastion/auth-types';

/** Configuration for the HIBP breach check service. */
export interface BreachCheckConfig {
  /** Base URL for the HIBP API (default: https://api.pwnedpasswords.com). */
  readonly apiBaseUrl: string;
  /** Request timeout in milliseconds (default: 5000). */
  readonly timeoutMs: number;
}

const DEFAULT_BREACH_CHECK_CONFIG: BreachCheckConfig = {
  apiBaseUrl: 'https://api.pwnedpasswords.com',
  timeoutMs: 5000,
} as const;

/**
 * Checks whether a password has been found in known data breaches
 * using the Have I Been Pwned k-anonymity API.
 *
 * Only the first 5 characters of the SHA-1 hash are sent to the API,
 * preserving the privacy of the full password.
 *
 * @param password - The plaintext password to check
 * @param config - Optional configuration overrides
 * @returns Result containing true if the password was breached, false otherwise
 */
export async function isPasswordBreached(
  password: string,
  config: BreachCheckConfig = DEFAULT_BREACH_CHECK_CONFIG,
): Promise<Result<boolean, InternalError>> {
  const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = sha1.substring(0, 5);
  const suffix = sha1.substring(5);

  try {
    const response = await fetch(`${config.apiBaseUrl}/range/${prefix}`, {
      signal: AbortSignal.timeout(config.timeoutMs),
      headers: {
        'User-Agent': 'Bastion-AuthCore',
      },
    });

    if (!response.ok) {
      return err(
        new InternalError(
          `HIBP API returned status ${String(response.status)}`,
          'BREACH_CHECK_API_ERROR',
        ),
      );
    }

    const body = await response.text();
    const lines = body.split('\n');

    for (const line of lines) {
      const [hashSuffix] = line.split(':');
      if (hashSuffix?.trim() === suffix) {
        return ok(true);
      }
    }

    return ok(false);
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      return err(new InternalError('HIBP API request timed out', 'BREACH_CHECK_TIMEOUT'));
    }
    const message = error instanceof Error ? error.message : 'Unknown error';
    return err(new InternalError(`Breach check failed: ${message}`, 'BREACH_CHECK_FAILED'));
  }
}

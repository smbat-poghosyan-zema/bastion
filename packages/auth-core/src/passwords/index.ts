import { InternalError, ValidationError, isOk } from '@bastion/auth-types';

import { isPasswordBreached } from './breach-check.js';
import { hashPassword, needsRehash, verifyPassword } from './hasher.js';
import { validatePasswordPolicy } from './policy.js';

import type { BreachCheckConfig } from './breach-check.js';
import type { HasherConfig } from './hasher.js';
import type { PasswordPolicyConfig, PasswordPolicyViolation } from './policy.js';
import type { Result } from '@bastion/auth-types';

export type { HasherConfig } from './hasher.js';
export type { BreachCheckConfig } from './breach-check.js';
export type { PasswordPolicyConfig, PasswordPolicyViolation } from './policy.js';
export { hashPassword, verifyPassword, needsRehash } from './hasher.js';
export { isPasswordBreached } from './breach-check.js';
export { validatePasswordPolicy, DEFAULT_PASSWORD_POLICY } from './policy.js';

/** Dependencies required by the password service. */
export interface PasswordServiceDeps {
  readonly hasherConfig?: HasherConfig;
  readonly policyConfig?: PasswordPolicyConfig;
  readonly breachCheckConfig?: BreachCheckConfig;
  /** Whether to check passwords against HIBP (default: true). */
  readonly enableBreachCheck?: boolean;
}

/** Public API of the password service. */
export interface PasswordService {
  /**
   * Hashes a password after validating it against policy and optionally checking for breaches.
   *
   * @param password - The plaintext password
   * @returns Result containing the hash or a validation/internal error
   */
  readonly hashPassword: (
    password: string,
  ) => Promise<Result<string, ValidationError | InternalError>>;

  /**
   * Verifies a plaintext password against a stored hash.
   *
   * @param hash - The stored Argon2id hash
   * @param password - The plaintext password to verify
   * @returns Result containing true/false or an error
   */
  readonly verifyPassword: (
    hash: string,
    password: string,
  ) => Promise<Result<boolean, InternalError>>;

  /**
   * Checks whether a hash needs rehashing with current parameters.
   *
   * @param hash - The stored hash to inspect
   * @returns true if rehashing is needed
   */
  readonly needsRehash: (hash: string) => boolean;

  /**
   * Validates a password against the configured policy.
   *
   * @param password - The plaintext password to validate
   * @returns Result containing the list of violations (empty if valid)
   */
  readonly validatePolicy: (password: string) => Result<readonly PasswordPolicyViolation[], never>;

  /**
   * Checks whether a password appears in known data breaches.
   *
   * @param password - The plaintext password to check
   * @returns Result containing true if breached, false otherwise
   */
  readonly checkBreach: (password: string) => Promise<Result<boolean, InternalError>>;
}

/**
 * Creates a password service with all password-related operations.
 *
 * @param deps - Configuration and dependencies for the service
 * @returns A PasswordService instance
 */
export function createPasswordService(deps: PasswordServiceDeps = {}): PasswordService {
  const enableBreachCheck = deps.enableBreachCheck !== false;

  return {
    async hashPassword(password: string) {
      const policyResult = validatePasswordPolicy(password, deps.policyConfig);
      if (isOk(policyResult) && policyResult.value.length > 0) {
        return {
          _tag: 'Err' as const,
          error: new ValidationError(
            'Password does not meet policy requirements',
            policyResult.value.map((v) => ({ field: 'password', message: v.message })),
            'PASSWORD_POLICY_VIOLATION',
          ),
        };
      }

      if (enableBreachCheck) {
        const breachResult = await isPasswordBreached(password, deps.breachCheckConfig);
        if (isOk(breachResult) && breachResult.value) {
          return {
            _tag: 'Err' as const,
            error: new ValidationError(
              'Password has been found in a data breach',
              [{ field: 'password', message: 'This password has appeared in a known data breach' }],
              'PASSWORD_BREACHED',
            ),
          };
        }
        // WHY: If breach check fails (network error), we allow the password through
        // rather than blocking registration. This is a soft check.
      }

      return hashPassword(password, deps.hasherConfig);
    },

    async verifyPassword(hash: string, password: string) {
      return verifyPassword(hash, password);
    },

    needsRehash(hash: string) {
      return needsRehash(hash, deps.hasherConfig);
    },

    validatePolicy(password: string) {
      return validatePasswordPolicy(password, deps.policyConfig);
    },

    async checkBreach(password: string) {
      return isPasswordBreached(password, deps.breachCheckConfig);
    },
  };
}

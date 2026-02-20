import { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, ok } from '@bastion/auth-types';

import type { Result } from '@bastion/auth-types';

/** Describes a single password policy violation. */
export interface PasswordPolicyViolation {
  readonly rule: string;
  readonly message: string;
}

/** Configuration for password policy validation. */
export interface PasswordPolicyConfig {
  /** Minimum password length (default: PASSWORD_MIN_LENGTH from auth-types). */
  readonly minLength: number;
  /** Maximum password length (default: PASSWORD_MAX_LENGTH from auth-types). */
  readonly maxLength: number;
  /** Require at least one uppercase letter (default: true). */
  readonly requireUppercase: boolean;
  /** Require at least one lowercase letter (default: true). */
  readonly requireLowercase: boolean;
  /** Require at least one digit (default: true). */
  readonly requireDigit: boolean;
  /** Require at least one special character (default: true). */
  readonly requireSpecial: boolean;
}

/** Default password policy matching OWASP guidelines. */
export const DEFAULT_PASSWORD_POLICY: PasswordPolicyConfig = {
  minLength: PASSWORD_MIN_LENGTH,
  maxLength: PASSWORD_MAX_LENGTH,
  requireUppercase: true,
  requireLowercase: true,
  requireDigit: true,
  requireSpecial: true,
} as const;

/**
 * Validates a password against the configured policy rules.
 *
 * @param password - The plaintext password to validate
 * @param config - Optional policy configuration overrides
 * @returns Result containing an empty array on success, or an array of violations
 */
export function validatePasswordPolicy(
  password: string,
  config: PasswordPolicyConfig = DEFAULT_PASSWORD_POLICY,
): Result<readonly PasswordPolicyViolation[], never> {
  const violations: PasswordPolicyViolation[] = [];

  if (password.length < config.minLength) {
    violations.push({
      rule: 'minLength',
      message: `Password must be at least ${String(config.minLength)} characters`,
    });
  }

  if (password.length > config.maxLength) {
    violations.push({
      rule: 'maxLength',
      message: `Password must not exceed ${String(config.maxLength)} characters`,
    });
  }

  if (config.requireUppercase && !/[A-Z]/.test(password)) {
    violations.push({
      rule: 'requireUppercase',
      message: 'Password must contain at least one uppercase letter',
    });
  }

  if (config.requireLowercase && !/[a-z]/.test(password)) {
    violations.push({
      rule: 'requireLowercase',
      message: 'Password must contain at least one lowercase letter',
    });
  }

  if (config.requireDigit && !/\d/.test(password)) {
    violations.push({
      rule: 'requireDigit',
      message: 'Password must contain at least one digit',
    });
  }

  if (config.requireSpecial && !/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password)) {
    violations.push({
      rule: 'requireSpecial',
      message: 'Password must contain at least one special character',
    });
  }

  return ok(violations);
}

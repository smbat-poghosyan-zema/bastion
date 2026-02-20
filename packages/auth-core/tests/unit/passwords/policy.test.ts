import { describe, it, expect } from 'vitest';
import { isOk } from '@bastion/auth-types';

import { validatePasswordPolicy, DEFAULT_PASSWORD_POLICY } from '../../../src/passwords/policy.js';

describe('validatePasswordPolicy', () => {
  it('should return empty violations for a compliant password', () => {
    const result = validatePasswordPolicy('SecureP@ssw0rd!');
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toHaveLength(0);
    }
  });

  it('should return minLength violation when password is too short', () => {
    const result = validatePasswordPolicy('Ab1!');
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const rules = result.value.map((v) => v.rule);
      expect(rules).toContain('minLength');
    }
  });

  it('should return maxLength violation when password exceeds max length', () => {
    const longPassword = 'A'.repeat(129) + 'a1!';
    const result = validatePasswordPolicy(longPassword);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const rules = result.value.map((v) => v.rule);
      expect(rules).toContain('maxLength');
    }
  });

  it('should return requireUppercase violation when no uppercase letter', () => {
    const result = validatePasswordPolicy('securepassw0rd!');
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const rules = result.value.map((v) => v.rule);
      expect(rules).toContain('requireUppercase');
    }
  });

  it('should return requireLowercase violation when no lowercase letter', () => {
    const result = validatePasswordPolicy('SECUREP@SSW0RD!');
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const rules = result.value.map((v) => v.rule);
      expect(rules).toContain('requireLowercase');
    }
  });

  it('should return requireDigit violation when no digit present', () => {
    const result = validatePasswordPolicy('SecurePassword!');
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const rules = result.value.map((v) => v.rule);
      expect(rules).toContain('requireDigit');
    }
  });

  it('should return requireSpecial violation when no special character', () => {
    const result = validatePasswordPolicy('SecurePassw0rd1');
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const rules = result.value.map((v) => v.rule);
      expect(rules).toContain('requireSpecial');
    }
  });

  it('should return multiple violations for a very weak password', () => {
    const result = validatePasswordPolicy('ab');
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('should respect custom policy config', () => {
    const result = validatePasswordPolicy('simple', {
      minLength: 4,
      maxLength: 20,
      requireUppercase: false,
      requireLowercase: true,
      requireDigit: false,
      requireSpecial: false,
    });
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toHaveLength(0);
    }
  });

  it('should export DEFAULT_PASSWORD_POLICY with correct values', () => {
    expect(DEFAULT_PASSWORD_POLICY.minLength).toBe(12);
    expect(DEFAULT_PASSWORD_POLICY.maxLength).toBe(128);
    expect(DEFAULT_PASSWORD_POLICY.requireUppercase).toBe(true);
    expect(DEFAULT_PASSWORD_POLICY.requireLowercase).toBe(true);
    expect(DEFAULT_PASSWORD_POLICY.requireDigit).toBe(true);
    expect(DEFAULT_PASSWORD_POLICY.requireSpecial).toBe(true);
  });
});

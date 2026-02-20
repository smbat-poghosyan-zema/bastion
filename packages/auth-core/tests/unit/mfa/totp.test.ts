import { describe, it, expect } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';
import * as OTPAuth from 'otpauth';

import { generateTOTPSecret, verifyTOTP } from '../../../src/mfa/totp.js';

describe('generateTOTPSecret', () => {
  it('should return a secret and URI for the given account', () => {
    const result = generateTOTPSecret('user@example.com');

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.secret).toBeTruthy();
      expect(result.value.uri).toContain('otpauth://totp/');
      expect(result.value.uri).toContain('user%40example.com');
      expect(result.value.uri).toContain('Bastion');
    }
  });

  it('should use custom issuer when configured', () => {
    const result = generateTOTPSecret('user@example.com', {
      issuer: 'CustomApp',
      digits: 6,
      period: 30,
      algorithm: 'SHA1',
      window: 1,
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.uri).toContain('CustomApp');
    }
  });

  it('should generate unique secrets on each call', () => {
    const result1 = generateTOTPSecret('user@example.com');
    const result2 = generateTOTPSecret('user@example.com');

    expect(isOk(result1)).toBe(true);
    expect(isOk(result2)).toBe(true);
    if (isOk(result1) && isOk(result2)) {
      expect(result1.value.secret).not.toBe(result2.value.secret);
    }
  });

  it('should return an error when configuration is invalid', () => {
    const result = generateTOTPSecret('user@example.com', {
      issuer: 'Bastion',
      digits: 6,
      period: 30,
      // SAFETY: Invalid algorithm is intentional to exercise error handling.
      algorithm: 'INVALID' as never,
      window: 1,
    });

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('TOTP_GENERATE_FAILED');
    }
  });

  it('should stringify non-error throwables during secret generation', () => {
    const config = {
      get issuer() {
        throw 'issuer-failed';
      },
      digits: 6,
      period: 30,
      algorithm: 'SHA1',
      window: 1,
    };

    // SAFETY: Invalid config getter is intentional to exercise fallback error-string branch.
    const result = generateTOTPSecret('user@example.com', config as never);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('TOTP_GENERATE_FAILED');
      expect(result.error.message).toContain('Unknown error');
    }
  });
});

describe('verifyTOTP', () => {
  it('should return true for a valid current TOTP code', () => {
    const secretResult = generateTOTPSecret('user@example.com');
    expect(isOk(secretResult)).toBe(true);
    if (!isOk(secretResult)) return;

    // Generate a valid code using the same secret
    const totp = new OTPAuth.TOTP({
      issuer: 'Bastion',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretResult.value.secret),
    });
    const validToken = totp.generate();

    const result = verifyTOTP(validToken, secretResult.value.secret);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe(true);
    }
  });

  it('should return false for an invalid TOTP code', () => {
    const secretResult = generateTOTPSecret('user@example.com');
    expect(isOk(secretResult)).toBe(true);
    if (!isOk(secretResult)) return;

    const result = verifyTOTP('000000', secretResult.value.secret);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe(false);
    }
  });

  it('should return false for a code from a different secret', () => {
    const secret1 = generateTOTPSecret('user1@example.com');
    const secret2 = generateTOTPSecret('user2@example.com');
    expect(isOk(secret1)).toBe(true);
    expect(isOk(secret2)).toBe(true);
    if (!isOk(secret1) || !isOk(secret2)) return;

    const totp = new OTPAuth.TOTP({
      issuer: 'Bastion',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret1.value.secret),
    });
    const token = totp.generate();

    const result = verifyTOTP(token, secret2.value.secret);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe(false);
    }
  });

  it('should return an error when secret is malformed', () => {
    const result = verifyTOTP('123456', 'not-base32');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('TOTP_VERIFY_FAILED');
    }
  });

  it('should stringify non-error throwables during verification', () => {
    const config = {
      get issuer() {
        throw 'verify-issuer-failed';
      },
      digits: 6,
      period: 30,
      algorithm: 'SHA1',
      window: 1,
    };

    // SAFETY: Invalid config getter is intentional to exercise fallback error-string branch.
    const result = verifyTOTP('123456', 'JBSWY3DPEHPK3PXP', config as never);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('TOTP_VERIFY_FAILED');
      expect(result.error.message).toContain('Unknown error');
    }
  });
});

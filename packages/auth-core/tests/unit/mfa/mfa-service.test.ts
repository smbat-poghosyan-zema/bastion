import { describe, it, expect } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';
import * as OTPAuth from 'otpauth';

import { createMFAService } from '../../../src/mfa/index.js';

import type { MFAService } from '../../../src/mfa/index.js';

const testWebAuthnConfig = {
  rpName: 'Test App',
  rpID: 'localhost',
  origin: 'http://localhost:3000',
};

describe('createMFAService', () => {
  let service: MFAService;

  beforeEach(() => {
    service = createMFAService({
      webAuthnConfig: testWebAuthnConfig,
    });
  });

  describe('TOTP', () => {
    it('should generate a TOTP secret', () => {
      const result = service.generateTOTPSecret('user@example.com');

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value.secret).toBeTruthy();
        expect(result.value.uri).toContain('otpauth://totp/');
      }
    });

    it('should verify a valid TOTP code', () => {
      const secretResult = service.generateTOTPSecret('user@example.com');
      expect(isOk(secretResult)).toBe(true);
      if (!isOk(secretResult)) return;

      const totp = new OTPAuth.TOTP({
        issuer: 'Bastion',
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secretResult.value.secret),
      });
      const validToken = totp.generate();

      const result = service.verifyTOTP(validToken, secretResult.value.secret);

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(true);
      }
    });

    it('should reject an invalid TOTP code', () => {
      const secretResult = service.generateTOTPSecret('user@example.com');
      expect(isOk(secretResult)).toBe(true);
      if (!isOk(secretResult)) return;

      const result = service.verifyTOTP('000000', secretResult.value.secret);

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(false);
      }
    });
  });

  describe('WebAuthn', () => {
    it('should generate registration options via the service', async () => {
      const result = await service.generateRegistrationOptions({
        userId: 'user-123',
        userName: 'user@example.com',
        userDisplayName: 'Test User',
      });

      expect(isOk(result)).toBe(true);
    });

    it('should generate authentication options via the service', async () => {
      const result = await service.generateAuthenticationOptions();

      expect(isOk(result)).toBe(true);
    });

    it('should verify registration via the service', async () => {
      // SAFETY: This intentionally invalid payload is used to exercise error handling.
      const result = await service.verifyRegistration({
        expectedChallenge: 'challenge',
        response: {},
      } as Parameters<MFAService['verifyRegistration']>[0]);

      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('WEBAUTHN_REG_VERIFY_FAILED');
      }
    });

    it('should verify authentication via the service', async () => {
      // SAFETY: This intentionally invalid payload is used to exercise error handling.
      const result = await service.verifyAuthentication({
        expectedChallenge: 'challenge',
        response: {},
        credential: {},
      } as Parameters<MFAService['verifyAuthentication']>[0]);

      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('WEBAUTHN_AUTH_VERIFY_FAILED');
      }
    });
  });

  describe('Backup Codes', () => {
    it('should generate backup codes', () => {
      const result = service.generateBackupCodes();

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value.plaintextCodes).toHaveLength(10);
        expect(result.value.hashedCodes).toHaveLength(10);
      }
    });

    it('should verify a valid backup code', () => {
      const genResult = service.generateBackupCodes();
      expect(isOk(genResult)).toBe(true);
      if (!isOk(genResult)) return;

      const code = genResult.value.plaintextCodes[0];
      if (code === undefined) return;

      const result = service.verifyBackupCode(code, genResult.value.hashedCodes);

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(0);
      }
    });

    it('should reject an invalid backup code', () => {
      const genResult = service.generateBackupCodes();
      expect(isOk(genResult)).toBe(true);
      if (!isOk(genResult)) return;

      const result = service.verifyBackupCode('0000-0000', genResult.value.hashedCodes);

      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('MFA_BACKUP_CODE_INVALID');
      }
    });
  });
});

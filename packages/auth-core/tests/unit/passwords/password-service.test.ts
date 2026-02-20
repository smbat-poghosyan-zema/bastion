import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';

import { createPasswordService } from '../../../src/passwords/index.js';

describe('createPasswordService', () => {
  const lowCostConfig = { memoryCost: 1024, timeCost: 1, parallelism: 1 };

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('hashPassword', () => {
    it('should hash a valid password after policy check', async () => {
      // WHY: Mock breach check to return "not breached" so hashing proceeds
      const mockResponse = {
        ok: true,
        text: vi.fn().mockResolvedValue('AAAA:1\n'),
      };
      vi.mocked(fetch).mockResolvedValue(mockResponse as unknown as Response);

      const service = createPasswordService({ hasherConfig: lowCostConfig });
      const result = await service.hashPassword('SecureP@ssw0rd!');

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toMatch(/^\$argon2id\$/);
      }
    });

    it('should return ValidationError when password violates policy', async () => {
      const service = createPasswordService({ hasherConfig: lowCostConfig });
      const result = await service.hashPassword('weak');

      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('PASSWORD_POLICY_VIOLATION');
      }
    });

    it('should return ValidationError when password is breached', async () => {
      // Simulate HIBP returning a match
      const crypto = await import('node:crypto');
      const sha1 = crypto.createHash('sha1').update('SecureP@ssw0rd!').digest('hex').toUpperCase();
      const suffix = sha1.substring(5);

      const mockResponse = {
        ok: true,
        text: vi.fn().mockResolvedValue(`${suffix}:100\n`),
      };
      vi.mocked(fetch).mockResolvedValue(mockResponse as unknown as Response);

      const service = createPasswordService({ hasherConfig: lowCostConfig });
      const result = await service.hashPassword('SecureP@ssw0rd!');

      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('PASSWORD_BREACHED');
      }
    });

    it('should allow hashing when breach check is disabled', async () => {
      const service = createPasswordService({
        hasherConfig: lowCostConfig,
        enableBreachCheck: false,
      });
      const result = await service.hashPassword('SecureP@ssw0rd!');

      expect(isOk(result)).toBe(true);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should proceed with hashing when breach check fails (soft check)', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('Network error'));

      const service = createPasswordService({ hasherConfig: lowCostConfig });
      const result = await service.hashPassword('SecureP@ssw0rd!');

      // WHY: Breach check failure is non-blocking — we still hash the password
      expect(isOk(result)).toBe(true);
    });
  });

  describe('verifyPassword', () => {
    it('should verify a correct password', async () => {
      const service = createPasswordService({
        hasherConfig: lowCostConfig,
        enableBreachCheck: false,
      });
      const hashResult = await service.hashPassword('SecureP@ssw0rd!');
      expect(isOk(hashResult)).toBe(true);
      if (!isOk(hashResult)) return;

      const verifyResult = await service.verifyPassword(hashResult.value, 'SecureP@ssw0rd!');
      expect(isOk(verifyResult)).toBe(true);
      if (isOk(verifyResult)) {
        expect(verifyResult.value).toBe(true);
      }
    });

    it('should reject an incorrect password', async () => {
      const service = createPasswordService({
        hasherConfig: lowCostConfig,
        enableBreachCheck: false,
      });
      const hashResult = await service.hashPassword('SecureP@ssw0rd!');
      expect(isOk(hashResult)).toBe(true);
      if (!isOk(hashResult)) return;

      const verifyResult = await service.verifyPassword(hashResult.value, 'WrongP@ssw0rd1');
      expect(isOk(verifyResult)).toBe(true);
      if (isOk(verifyResult)) {
        expect(verifyResult.value).toBe(false);
      }
    });
  });

  describe('needsRehash', () => {
    it('should return false for a hash with current parameters', async () => {
      const service = createPasswordService({
        hasherConfig: lowCostConfig,
        enableBreachCheck: false,
      });
      const hashResult = await service.hashPassword('SecureP@ssw0rd!');
      expect(isOk(hashResult)).toBe(true);
      if (!isOk(hashResult)) return;

      expect(service.needsRehash(hashResult.value)).toBe(false);
    });
  });

  describe('validatePolicy', () => {
    it('should return violations for a weak password', () => {
      const service = createPasswordService();
      const result = service.validatePolicy('short');

      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value.length).toBeGreaterThan(0);
      }
    });
  });

  describe('checkBreach', () => {
    it('should delegate to isPasswordBreached', async () => {
      const mockResponse = {
        ok: true,
        text: vi.fn().mockResolvedValue('AAAA:1\n'),
      };
      vi.mocked(fetch).mockResolvedValue(mockResponse as unknown as Response);

      const service = createPasswordService();
      const result = await service.checkBreach('SecureP@ssw0rd!');

      expect(isOk(result)).toBe(true);
      expect(fetch).toHaveBeenCalled();
    });
  });
});

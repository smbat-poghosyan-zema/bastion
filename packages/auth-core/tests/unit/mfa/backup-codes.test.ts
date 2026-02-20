import { describe, it, expect } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';

import { generateBackupCodes, verifyBackupCode } from '../../../src/mfa/backup-codes.js';

describe('generateBackupCodes', () => {
  it('should generate 10 codes by default', () => {
    const result = generateBackupCodes();

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.plaintextCodes).toHaveLength(10);
      expect(result.value.hashedCodes).toHaveLength(10);
    }
  });

  it('should generate codes in dash-separated hex format', () => {
    const result = generateBackupCodes();

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      for (const code of result.value.plaintextCodes) {
        expect(code).toMatch(/^[0-9a-f]{4}-[0-9a-f]{4}$/);
      }
    }
  });

  it('should generate unique codes within a set', () => {
    const result = generateBackupCodes();

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const uniqueCodes = new Set(result.value.plaintextCodes);
      expect(uniqueCodes.size).toBe(result.value.plaintextCodes.length);
    }
  });

  it('should respect custom count and codeLength', () => {
    const result = generateBackupCodes({ count: 5, codeLength: 6 });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.plaintextCodes).toHaveLength(5);
      expect(result.value.hashedCodes).toHaveLength(5);
      for (const code of result.value.plaintextCodes) {
        // 6 bytes = 12 hex chars, split in half = 6-6
        expect(code).toMatch(/^[0-9a-f]{6}-[0-9a-f]{6}$/);
      }
    }
  });

  it('should produce hashes that are valid hex strings', () => {
    const result = generateBackupCodes();

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      for (const hash of result.value.hashedCodes) {
        expect(hash).toMatch(/^[0-9a-f]{64}$/); // SHA-256 = 64 hex chars
      }
    }
  });

  it('should return an error when generation config is invalid', () => {
    const result = generateBackupCodes({ count: 1, codeLength: -1 });

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('BACKUP_CODES_GENERATE_FAILED');
    }
  });
});

describe('verifyBackupCode', () => {
  it('should return Ok with index when code matches a stored hash', () => {
    const genResult = generateBackupCodes();
    expect(isOk(genResult)).toBe(true);
    if (!isOk(genResult)) return;

    const codeToVerify = genResult.value.plaintextCodes[3];
    if (codeToVerify === undefined) return;

    const result = verifyBackupCode(codeToVerify, genResult.value.hashedCodes);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe(3);
    }
  });

  it('should return Err when code does not match any stored hash', () => {
    const genResult = generateBackupCodes();
    expect(isOk(genResult)).toBe(true);
    if (!isOk(genResult)) return;

    const result = verifyBackupCode('0000-0000', genResult.value.hashedCodes);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('MFA_BACKUP_CODE_INVALID');
    }
  });

  it('should return Err for empty stored hashes array', () => {
    const result = verifyBackupCode('abcd-ef01', []);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('MFA_BACKUP_CODE_INVALID');
    }
  });

  it('should verify each code independently', () => {
    const genResult = generateBackupCodes({ count: 3, codeLength: 4 });
    expect(isOk(genResult)).toBe(true);
    if (!isOk(genResult)) return;

    for (let i = 0; i < genResult.value.plaintextCodes.length; i++) {
      const code = genResult.value.plaintextCodes[i];
      if (code === undefined) continue;

      const result = verifyBackupCode(code, genResult.value.hashedCodes);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(i);
      }
    }
  });

  it('should skip undefined hash entries safely', () => {
    const genResult = generateBackupCodes({ count: 1, codeLength: 4 });
    expect(isOk(genResult)).toBe(true);
    if (!isOk(genResult)) return;

    const code = genResult.value.plaintextCodes[0];
    const hash = genResult.value.hashedCodes[0];
    if (code === undefined || hash === undefined) return;

    // SAFETY: Sparse arrays are intentionally used to exercise undefined-entry handling.
    const hashes = [undefined, hash] as unknown as string[];
    const result = verifyBackupCode(code, hashes);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe(1);
    }
  });
});

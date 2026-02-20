import { describe, it, expect } from 'vitest';
import { TOKEN_DEFAULTS, isOk, isErr } from '@bastion/auth-types';

import {
  generateRefreshToken,
  hashRefreshToken,
  createRefreshTokenFamily,
  validateRefreshTokenReuse,
} from '../../../src/tokens/refresh-token.js';

describe('refresh-token', () => {
  describe('generateRefreshToken', () => {
    it('should generate a 128-character hex string (64 bytes)', () => {
      const result = generateRefreshToken();

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.token).toHaveLength(128);
      expect(result.value.token).toMatch(/^[0-9a-f]+$/);
    });

    it('should include a SHA-256 hash of the token', () => {
      const result = generateRefreshToken();
      if (!isOk(result)) return;

      expect(result.value.hash).toHaveLength(64);
      expect(result.value.hash).toMatch(/^[0-9a-f]+$/);
      // Verify the hash matches
      expect(result.value.hash).toBe(hashRefreshToken(result.value.token));
    });

    it('should generate unique tokens on each call', () => {
      const result1 = generateRefreshToken();
      const result2 = generateRefreshToken();
      if (!isOk(result1) || !isOk(result2)) return;

      expect(result1.value.token).not.toBe(result2.value.token);
      expect(result1.value.hash).not.toBe(result2.value.hash);
    });

    it('should return an error when token length configuration is invalid', () => {
      const originalLength = TOKEN_DEFAULTS.refreshToken.length;
      Object.defineProperty(TOKEN_DEFAULTS.refreshToken, 'length', {
        value: -1,
        configurable: true,
      });

      try {
        const result = generateRefreshToken();

        expect(isErr(result)).toBe(true);
        if (!isErr(result)) return;
        expect(result.error.code).toBe('TOKEN_GENERATE_FAILED');
      } finally {
        Object.defineProperty(TOKEN_DEFAULTS.refreshToken, 'length', {
          value: originalLength,
          configurable: true,
        });
      }
    });

    it('should stringify non-error throwables during generation failures', () => {
      const originalLength = TOKEN_DEFAULTS.refreshToken.length;
      Object.defineProperty(TOKEN_DEFAULTS.refreshToken, 'length', {
        // SAFETY: Intentional non-error throw to exercise fallback error-string branch.
        value: {
          valueOf: () => {
            throw 'length-failed';
          },
        },
        configurable: true,
      });

      try {
        const result = generateRefreshToken();

        expect(isErr(result)).toBe(true);
        if (!isErr(result)) return;
        expect(result.error.code).toBe('TOKEN_GENERATE_FAILED');
        expect(String(result.error.context?.['cause'])).toContain('"size"');
      } finally {
        Object.defineProperty(TOKEN_DEFAULTS.refreshToken, 'length', {
          value: originalLength,
          configurable: true,
        });
      }
    });
  });

  describe('hashRefreshToken', () => {
    it('should produce a deterministic SHA-256 hash', () => {
      const token = 'a'.repeat(128);
      const hash1 = hashRefreshToken(token);
      const hash2 = hashRefreshToken(token);

      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64);
    });

    it('should produce different hashes for different tokens', () => {
      const hash1 = hashRefreshToken('token-a');
      const hash2 = hashRefreshToken('token-b');

      expect(hash1).not.toBe(hash2);
    });
  });

  describe('createRefreshTokenFamily', () => {
    it('should create a family with correct fields', () => {
      const result = createRefreshTokenFamily('family-1', 'hash-abc');

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.familyId).toBe('family-1');
      expect(result.value.currentHash).toBe('hash-abc');
      expect(result.value.createdAt).toBeInstanceOf(Date);
      expect(result.value.expiresAt).toBeInstanceOf(Date);
    });

    it('should set expiration to 7 days from creation', () => {
      const result = createRefreshTokenFamily('family-2', 'hash-def');
      if (!isOk(result)) return;

      const diff = result.value.expiresAt.getTime() - result.value.createdAt.getTime();
      const sevenDays = 7 * 24 * 60 * 60 * 1000;

      expect(diff).toBe(sevenDays);
    });

    it('should return an error when Date construction fails', () => {
      const originalDate = globalThis.Date;

      class FailingDate extends Date {
        constructor(...args: ConstructorParameters<typeof Date>) {
          if (args.length === 0) {
            throw new Error('date failed');
          }
          super(...args);
        }
      }

      Object.defineProperty(globalThis, 'Date', {
        value: FailingDate,
        configurable: true,
      });

      try {
        const result = createRefreshTokenFamily('family-date-error', 'hash');

        expect(isErr(result)).toBe(true);
        if (!isErr(result)) return;
        expect(result.error.code).toBe('TOKEN_FAMILY_CREATE_FAILED');
      } finally {
        Object.defineProperty(globalThis, 'Date', {
          value: originalDate,
          configurable: true,
        });
      }
    });

    it('should stringify non-error throwables during family creation failures', () => {
      const originalDate = globalThis.Date;

      class FailingDate extends Date {
        constructor(...args: ConstructorParameters<typeof Date>) {
          if (args.length === 0) {
            throw 'date-non-error';
          }
          super(...args);
        }
      }

      Object.defineProperty(globalThis, 'Date', {
        value: FailingDate,
        configurable: true,
      });

      try {
        const result = createRefreshTokenFamily('family-date-non-error', 'hash');

        expect(isErr(result)).toBe(true);
        if (!isErr(result)) return;
        expect(result.error.code).toBe('TOKEN_FAMILY_CREATE_FAILED');
        expect(result.error.context?.['cause']).toBe('date-non-error');
      } finally {
        Object.defineProperty(globalThis, 'Date', {
          value: originalDate,
          configurable: true,
        });
      }
    });
  });

  describe('validateRefreshTokenReuse', () => {
    it('should return valid when the presented hash matches the current hash', () => {
      const familyResult = createRefreshTokenFamily('fam-1', 'current-hash');
      if (!isOk(familyResult)) throw new Error('family create failed');

      const result = validateRefreshTokenReuse('current-hash', familyResult.value);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.isValid).toBe(true);
      expect(result.value.familyCompromised).toBe(false);
    });

    it('should flag family as compromised when a non-current hash is presented', () => {
      const familyResult = createRefreshTokenFamily('fam-2', 'current-hash');
      if (!isOk(familyResult)) throw new Error('family create failed');

      const result = validateRefreshTokenReuse('old-rotated-hash', familyResult.value);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.isValid).toBe(false);
      expect(result.value.familyCompromised).toBe(true);
    });

    it('should return an error when the family has expired', () => {
      const family = {
        familyId: 'expired-fam',
        currentHash: 'some-hash',
        createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
      };

      const result = validateRefreshTokenReuse('some-hash', family);

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;

      expect(result.error.code).toBe('TOKEN_FAMILY_EXPIRED');
    });
  });
});

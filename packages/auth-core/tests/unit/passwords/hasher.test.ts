import { describe, it, expect } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';

import { hashPassword, verifyPassword, needsRehash } from '../../../src/passwords/hasher.js';

describe('hashPassword', () => {
  it('should return an Ok result containing a valid Argon2id hash', async () => {
    const result = await hashPassword('SecureP@ssw0rd!');

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toMatch(/^\$argon2id\$/);
    }
  });

  it('should produce different hashes for the same password (due to salt)', async () => {
    const result1 = await hashPassword('SecureP@ssw0rd!');
    const result2 = await hashPassword('SecureP@ssw0rd!');

    expect(isOk(result1)).toBe(true);
    expect(isOk(result2)).toBe(true);
    if (isOk(result1) && isOk(result2)) {
      expect(result1.value).not.toBe(result2.value);
    }
  });

  it('should use custom config when provided', async () => {
    const result = await hashPassword('SecureP@ssw0rd!', {
      memoryCost: 1024,
      timeCost: 1,
      parallelism: 1,
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toMatch(/^\$argon2id\$/);
      // WHY: Lower cost params produce a different hash encoding with m=1024
      expect(result.value).toContain('m=1024');
    }
  });
});

describe('verifyPassword', () => {
  it('should return true when password matches hash', async () => {
    const password = 'SecureP@ssw0rd!';
    const hashResult = await hashPassword(password, {
      memoryCost: 1024,
      timeCost: 1,
      parallelism: 1,
    });
    expect(isOk(hashResult)).toBe(true);
    if (!isOk(hashResult)) return;

    const verifyResult = await verifyPassword(hashResult.value, password);
    expect(isOk(verifyResult)).toBe(true);
    if (isOk(verifyResult)) {
      expect(verifyResult.value).toBe(true);
    }
  });

  it('should return false when password does not match hash', async () => {
    const hashResult = await hashPassword('SecureP@ssw0rd!', {
      memoryCost: 1024,
      timeCost: 1,
      parallelism: 1,
    });
    expect(isOk(hashResult)).toBe(true);
    if (!isOk(hashResult)) return;

    const verifyResult = await verifyPassword(hashResult.value, 'WrongPassword!1');
    expect(isOk(verifyResult)).toBe(true);
    if (isOk(verifyResult)) {
      expect(verifyResult.value).toBe(false);
    }
  });

  it('should return Err for an invalid hash format', async () => {
    const result = await verifyPassword('not-a-valid-hash', 'password');
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('PASSWORD_VERIFY_FAILED');
    }
  });
});

describe('needsRehash', () => {
  it('should return false for a hash with current parameters', async () => {
    const config = { memoryCost: 1024, timeCost: 1, parallelism: 1 };
    const hashResult = await hashPassword('SecureP@ssw0rd!', config);
    expect(isOk(hashResult)).toBe(true);
    if (!isOk(hashResult)) return;

    expect(needsRehash(hashResult.value, config)).toBe(false);
  });

  it('should return true when parameters have been upgraded', async () => {
    const oldConfig = { memoryCost: 1024, timeCost: 1, parallelism: 1 };
    const newConfig = { memoryCost: 2048, timeCost: 2, parallelism: 2 };

    const hashResult = await hashPassword('SecureP@ssw0rd!', oldConfig);
    expect(isOk(hashResult)).toBe(true);
    if (!isOk(hashResult)) return;

    expect(needsRehash(hashResult.value, newConfig)).toBe(true);
  });
});

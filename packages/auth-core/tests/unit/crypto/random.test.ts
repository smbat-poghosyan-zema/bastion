import { describe, it, expect } from 'vitest';

import {
  generateId,
  generateSecret,
  generateNumericCode,
  timingSafeCompare,
} from '../../../src/crypto/random.js';

describe('generateId', () => {
  it('should return a 32-character hex string with default byte length', () => {
    const id = generateId();
    expect(id).toHaveLength(32);
    expect(id).toMatch(/^[0-9a-f]{32}$/);
  });

  it('should return unique values on each call', () => {
    const ids = new Set(Array.from({ length: 100 }, () => generateId()));
    expect(ids.size).toBe(100);
  });

  it('should respect custom byte length', () => {
    const id = generateId(8);
    expect(id).toHaveLength(16);
    expect(id).toMatch(/^[0-9a-f]{16}$/);
  });

  it('should return a 2-character hex string for 1 byte', () => {
    const id = generateId(1);
    expect(id).toHaveLength(2);
    expect(id).toMatch(/^[0-9a-f]{2}$/);
  });
});

describe('generateSecret', () => {
  it('should return a 64-character hex string with default byte length', () => {
    const secret = generateSecret();
    expect(secret).toHaveLength(64);
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
  });

  it('should return unique values on each call', () => {
    const secrets = new Set(Array.from({ length: 100 }, () => generateSecret()));
    expect(secrets.size).toBe(100);
  });

  it('should respect custom byte length', () => {
    const secret = generateSecret(16);
    expect(secret).toHaveLength(32);
    expect(secret).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe('generateNumericCode', () => {
  it('should return a 6-digit string with default length', () => {
    const code = generateNumericCode();
    expect(code).toHaveLength(6);
    expect(code).toMatch(/^\d{6}$/);
  });

  it('should return a zero-padded string', () => {
    // Run many times to verify padding works even for small random numbers
    for (let i = 0; i < 50; i++) {
      const code = generateNumericCode(8);
      expect(code).toHaveLength(8);
      expect(code).toMatch(/^\d{8}$/);
    }
  });

  it('should respect custom length of 1', () => {
    const code = generateNumericCode(1);
    expect(code).toHaveLength(1);
    expect(code).toMatch(/^\d$/);
  });

  it('should respect custom length of 18', () => {
    const code = generateNumericCode(18);
    expect(code).toHaveLength(18);
    expect(code).toMatch(/^\d{18}$/);
  });

  it('should throw RangeError for length 0', () => {
    expect(() => generateNumericCode(0)).toThrow(RangeError);
    expect(() => generateNumericCode(0)).toThrow('Numeric code length must be between 1 and 18');
  });

  it('should throw RangeError for length greater than 18', () => {
    expect(() => generateNumericCode(19)).toThrow(RangeError);
  });

  it('should throw RangeError for negative length', () => {
    expect(() => generateNumericCode(-1)).toThrow(RangeError);
  });

  it('should generate varied codes across multiple calls', () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateNumericCode()));
    // With 6-digit codes and 50 runs, we should get many unique values
    expect(codes.size).toBeGreaterThan(30);
  });
});

describe('timingSafeCompare', () => {
  it('should return true for equal strings', () => {
    expect(timingSafeCompare('hello', 'hello')).toBe(true);
  });

  it('should return false for different strings of equal length', () => {
    expect(timingSafeCompare('hello', 'world')).toBe(false);
  });

  it('should return false for strings of different length', () => {
    expect(timingSafeCompare('short', 'a longer string')).toBe(false);
  });

  it('should return false when first string is empty', () => {
    expect(timingSafeCompare('', 'notempty')).toBe(false);
  });

  it('should return false when second string is empty', () => {
    expect(timingSafeCompare('notempty', '')).toBe(false);
  });

  it('should return false when both strings are empty', () => {
    expect(timingSafeCompare('', '')).toBe(false);
  });

  it('should handle unicode strings correctly', () => {
    expect(timingSafeCompare('café', 'café')).toBe(true);
    expect(timingSafeCompare('café', 'cafe')).toBe(false);
  });

  it('should handle long strings correctly', () => {
    const long = 'a'.repeat(10000);
    expect(timingSafeCompare(long, long)).toBe(true);
    expect(timingSafeCompare(long, long.slice(0, -1) + 'b')).toBe(false);
  });
});

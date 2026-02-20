import { describe, it, expect } from 'vitest';

import {
  ok,
  err,
  isOk,
  isErr,
  unwrap,
  unwrapOr,
  mapResult,
  flatMapResult,
} from '../../src/index.js';

import type { Result } from '../../src/index.js';

describe('Result', () => {
  describe('ok', () => {
    it('should create an Ok result', () => {
      const result = ok(42);
      expect(result._tag).toBe('Ok');
      expect(result).toEqual({ _tag: 'Ok', value: 42 });
    });

    it('should handle string values', () => {
      const result = ok('hello');
      expect(result).toEqual({ _tag: 'Ok', value: 'hello' });
    });

    it('should handle null values', () => {
      const result = ok(null);
      expect(result).toEqual({ _tag: 'Ok', value: null });
    });
  });

  describe('err', () => {
    it('should create an Err result', () => {
      const result = err('something failed');
      expect(result._tag).toBe('Err');
      expect(result).toEqual({ _tag: 'Err', error: 'something failed' });
    });

    it('should handle Error objects', () => {
      const error = new Error('fail');
      const result = err(error);
      expect(result).toEqual({ _tag: 'Err', error });
    });
  });

  describe('isOk', () => {
    it('should return true for Ok result', () => {
      expect(isOk(ok(1))).toBe(true);
    });

    it('should return false for Err result', () => {
      expect(isOk(err('fail'))).toBe(false);
    });
  });

  describe('isErr', () => {
    it('should return true for Err result', () => {
      expect(isErr(err('fail'))).toBe(true);
    });

    it('should return false for Ok result', () => {
      expect(isErr(ok(1))).toBe(false);
    });
  });

  describe('unwrap', () => {
    it('should return value for Ok result', () => {
      expect(unwrap(ok(42))).toBe(42);
    });

    it('should throw for Err result', () => {
      expect(() => unwrap(err('fail'))).toThrow('Called unwrap on an Err result: fail');
    });
  });

  describe('unwrapOr', () => {
    it('should return value for Ok result', () => {
      expect(unwrapOr(ok(42), 0)).toBe(42);
    });

    it('should return default for Err result', () => {
      expect(unwrapOr(err('fail'), 0)).toBe(0);
    });
  });

  describe('mapResult', () => {
    it('should transform Ok value', () => {
      const result = mapResult(ok(2), (n) => n * 3);
      expect(result).toEqual(ok(6));
    });

    it('should pass through Err unchanged', () => {
      const original = err('fail');
      const result = mapResult(original, (n: number) => n * 3);
      expect(result).toBe(original);
    });
  });

  describe('flatMapResult', () => {
    it('should chain Ok results', () => {
      const divide = (n: number): Result<number, string> =>
        n === 0 ? err('division by zero') : ok(100 / n);

      const result = flatMapResult(ok(5), divide);
      expect(result).toEqual(ok(20));
    });

    it('should short-circuit on inner Err', () => {
      const divide = (n: number): Result<number, string> =>
        n === 0 ? err('division by zero') : ok(100 / n);

      const result = flatMapResult(ok(0), divide);
      expect(result).toEqual(err('division by zero'));
    });

    it('should pass through outer Err unchanged', () => {
      const original = err('already failed') as Result<number, string>;
      const result = flatMapResult(original, (n) => ok(n * 2));
      expect(result).toBe(original);
    });
  });
});

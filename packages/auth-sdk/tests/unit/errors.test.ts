import { describe, it, expect } from 'vitest';

import { BastionApiError } from '../../src/errors.js';

describe('BastionApiError', () => {
  describe('constructor', () => {
    it('should create an error with required fields when given message, code, and statusCode', () => {
      const error = new BastionApiError('Not found', 'NOT_FOUND', 404);

      expect(error.message).toBe('Not found');
      expect(error.code).toBe('NOT_FOUND');
      expect(error.statusCode).toBe(404);
      expect(error.isOperational).toBe(true);
      expect(error.details).toBeUndefined();
      expect(error.retryAfter).toBeUndefined();
    });

    it('should create an error with details when validation details are provided', () => {
      const details = [{ field: 'email', message: 'Invalid email' }] as const;
      const error = new BastionApiError('Validation failed', 'VALIDATION_ERROR', 400, details);

      expect(error.details).toEqual(details);
      expect(error.retryAfter).toBeUndefined();
    });

    it('should create an error with retryAfter when rate limited', () => {
      const error = new BastionApiError(
        'Too many requests',
        'RATE_LIMIT_ERROR',
        429,
        undefined,
        60,
      );

      expect(error.retryAfter).toBe(60);
      expect(error.details).toBeUndefined();
    });

    it('should create an error with both details and retryAfter when all fields are provided', () => {
      const details = [{ field: 'token', message: 'Expired' }] as const;
      const error = new BastionApiError('Failed', 'SOME_ERROR', 400, details, 30);

      expect(error.details).toEqual(details);
      expect(error.retryAfter).toBe(30);
    });

    it('should be an instance of Error when checked with instanceof', () => {
      const error = new BastionApiError('Test', 'TEST', 500);
      expect(error).toBeInstanceOf(Error);
    });

    it('should have the name BastionApiError when inspected', () => {
      const error = new BastionApiError('Test', 'TEST', 500);
      expect(error.name).toBe('BastionApiError');
    });
  });

  describe('toJSON', () => {
    it('should serialize basic fields when no details or retryAfter are present', () => {
      const error = new BastionApiError('Not found', 'NOT_FOUND', 404);
      const json = error.toJSON();

      expect(json['message']).toBe('Not found');
      expect(json['code']).toBe('NOT_FOUND');
      expect(json['statusCode']).toBe(404);
      expect(json['isOperational']).toBe(true);
      expect(json).not.toHaveProperty('details');
      expect(json).not.toHaveProperty('retryAfter');
    });

    it('should include details in JSON when validation details are present', () => {
      const details = [{ field: 'email', message: 'Invalid' }] as const;
      const error = new BastionApiError('Bad request', 'VALIDATION_ERROR', 400, details);
      const json = error.toJSON();

      expect(json['details']).toEqual(details);
    });

    it('should include retryAfter in JSON when rate limit retryAfter is present', () => {
      const error = new BastionApiError('Rate limited', 'RATE_LIMIT', 429, undefined, 120);
      const json = error.toJSON();

      expect(json['retryAfter']).toBe(120);
    });

    it('should include all fields in JSON when both details and retryAfter are present', () => {
      const details = [{ field: 'x', message: 'y' }] as const;
      const error = new BastionApiError('Err', 'CODE', 400, details, 10);
      const json = error.toJSON();

      expect(json['details']).toEqual(details);
      expect(json['retryAfter']).toBe(10);
      expect(json['code']).toBe('CODE');
    });
  });
});

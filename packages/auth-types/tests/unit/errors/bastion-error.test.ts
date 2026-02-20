import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  BastionError,
  AuthenticationError,
  AuthorizationError,
  ValidationError,
  RateLimitError,
  TenantError,
  NotFoundError,
  ConflictError,
  InternalError,
} from '../../../src/index.js';

describe('BastionError', () => {
  it('should set all properties correctly', () => {
    const error = new BastionError('test message', 'TEST_CODE', 500, true, { key: 'value' });
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(BastionError);
    expect(error.message).toBe('test message');
    expect(error.code).toBe('TEST_CODE');
    expect(error.statusCode).toBe(500);
    expect(error.isOperational).toBe(true);
    expect(error.context).toEqual({ key: 'value' });
    expect(error.name).toBe('BastionError');
  });

  it('should default isOperational to true', () => {
    const error = new BastionError('test', 'CODE', 400);
    expect(error.isOperational).toBe(true);
  });

  it('should default context to undefined', () => {
    const error = new BastionError('test', 'CODE', 400);
    expect(error.context).toBeUndefined();
  });

  describe('toJSON', () => {
    it('should include stack in non-production', () => {
      const error = new BastionError('test', 'CODE', 400);
      const json = error.toJSON();
      expect(json['name']).toBe('BastionError');
      expect(json['message']).toBe('test');
      expect(json['code']).toBe('CODE');
      expect(json['statusCode']).toBe(400);
      expect(json['isOperational']).toBe(true);
      expect(json['stack']).toBeDefined();
    });

    it('should exclude stack in production', () => {
      const original = process.env['NODE_ENV'];
      process.env['NODE_ENV'] = 'production';
      try {
        const error = new BastionError('test', 'CODE', 400);
        const json = error.toJSON();
        expect(json['stack']).toBeUndefined();
      } finally {
        process.env['NODE_ENV'] = original;
      }
    });

    it('should include context when present', () => {
      const error = new BastionError('test', 'CODE', 400, true, { foo: 'bar' });
      const json = error.toJSON();
      expect(json['context']).toEqual({ foo: 'bar' });
    });

    it('should exclude context when undefined', () => {
      const error = new BastionError('test', 'CODE', 400);
      const json = error.toJSON();
      expect(json).not.toHaveProperty('context');
    });
  });
});

describe('AuthenticationError', () => {
  it('should have statusCode 401 and default code', () => {
    const error = new AuthenticationError('Invalid token');
    expect(error).toBeInstanceOf(BastionError);
    expect(error).toBeInstanceOf(AuthenticationError);
    expect(error.statusCode).toBe(401);
    expect(error.code).toBe('AUTH_ERROR');
    expect(error.isOperational).toBe(true);
    expect(error.name).toBe('AuthenticationError');
  });

  it('should accept custom code and context', () => {
    const error = new AuthenticationError('Bad creds', 'AUTH_BAD_CREDS', { userId: '123' });
    expect(error.code).toBe('AUTH_BAD_CREDS');
    expect(error.context).toEqual({ userId: '123' });
  });
});

describe('AuthorizationError', () => {
  it('should have statusCode 403 and default code', () => {
    const error = new AuthorizationError('Forbidden');
    expect(error).toBeInstanceOf(BastionError);
    expect(error).toBeInstanceOf(AuthorizationError);
    expect(error.statusCode).toBe(403);
    expect(error.code).toBe('AUTHZ_ERROR');
    expect(error.isOperational).toBe(true);
    expect(error.name).toBe('AuthorizationError');
  });

  it('should accept custom code and context', () => {
    const error = new AuthorizationError('No access', 'AUTHZ_DENIED', { resource: 'users' });
    expect(error.code).toBe('AUTHZ_DENIED');
    expect(error.context).toEqual({ resource: 'users' });
  });
});

describe('ValidationError', () => {
  it('should have statusCode 400 and default code', () => {
    const error = new ValidationError('Invalid input');
    expect(error).toBeInstanceOf(BastionError);
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.isOperational).toBe(true);
    expect(error.name).toBe('ValidationError');
    expect(error.details).toEqual([]);
  });

  it('should include details field', () => {
    const details = [{ field: 'email', message: 'Required' }];
    const error = new ValidationError('Invalid', details);
    expect(error.details).toEqual(details);
  });

  it('should include details in toJSON', () => {
    const details = [{ field: 'email', message: 'Required' }];
    const error = new ValidationError('Invalid', details);
    const json = error.toJSON();
    expect(json['details']).toEqual(details);
  });

  it('should accept custom code and context', () => {
    const error = new ValidationError('Bad', [], 'CUSTOM_VAL', { form: 'login' });
    expect(error.code).toBe('CUSTOM_VAL');
    expect(error.context).toEqual({ form: 'login' });
  });
});

describe('RateLimitError', () => {
  it('should have statusCode 429 and retryAfter', () => {
    const error = new RateLimitError('Too many requests', 60);
    expect(error).toBeInstanceOf(BastionError);
    expect(error).toBeInstanceOf(RateLimitError);
    expect(error.statusCode).toBe(429);
    expect(error.code).toBe('RATE_LIMIT_ERROR');
    expect(error.isOperational).toBe(true);
    expect(error.retryAfter).toBe(60);
    expect(error.name).toBe('RateLimitError');
  });

  it('should include retryAfter in toJSON', () => {
    const error = new RateLimitError('Slow down', 30);
    const json = error.toJSON();
    expect(json['retryAfter']).toBe(30);
  });

  it('should accept custom code and context', () => {
    const error = new RateLimitError('Rate limit', 10, 'RL_CUSTOM', { endpoint: '/login' });
    expect(error.code).toBe('RL_CUSTOM');
    expect(error.context).toEqual({ endpoint: '/login' });
  });
});

describe('TenantError', () => {
  it('should have statusCode 400 and default code', () => {
    const error = new TenantError('Tenant not found');
    expect(error).toBeInstanceOf(BastionError);
    expect(error).toBeInstanceOf(TenantError);
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe('TENANT_ERROR');
    expect(error.isOperational).toBe(true);
    expect(error.name).toBe('TenantError');
  });

  it('should accept custom code and context', () => {
    const error = new TenantError('Disabled', 'TENANT_DISABLED', { tenantId: 'abc' });
    expect(error.code).toBe('TENANT_DISABLED');
    expect(error.context).toEqual({ tenantId: 'abc' });
  });
});

describe('NotFoundError', () => {
  it('should have statusCode 404 and default code', () => {
    const error = new NotFoundError('User not found');
    expect(error).toBeInstanceOf(BastionError);
    expect(error).toBeInstanceOf(NotFoundError);
    expect(error.statusCode).toBe(404);
    expect(error.code).toBe('NOT_FOUND');
    expect(error.isOperational).toBe(true);
    expect(error.name).toBe('NotFoundError');
  });

  it('should accept custom code and context', () => {
    const error = new NotFoundError('Missing', 'USER_NOT_FOUND', { userId: '123' });
    expect(error.code).toBe('USER_NOT_FOUND');
    expect(error.context).toEqual({ userId: '123' });
  });
});

describe('ConflictError', () => {
  it('should have statusCode 409 and default code', () => {
    const error = new ConflictError('Email taken');
    expect(error).toBeInstanceOf(BastionError);
    expect(error).toBeInstanceOf(ConflictError);
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe('CONFLICT');
    expect(error.isOperational).toBe(true);
    expect(error.name).toBe('ConflictError');
  });

  it('should accept custom code and context', () => {
    const error = new ConflictError('Dup', 'DUPLICATE_EMAIL', { email: 'a@b.c' });
    expect(error.code).toBe('DUPLICATE_EMAIL');
    expect(error.context).toEqual({ email: 'a@b.c' });
  });
});

describe('InternalError', () => {
  it('should have statusCode 500 and isOperational false', () => {
    const error = new InternalError('Something broke');
    expect(error).toBeInstanceOf(BastionError);
    expect(error).toBeInstanceOf(InternalError);
    expect(error.statusCode).toBe(500);
    expect(error.code).toBe('INTERNAL_ERROR');
    expect(error.isOperational).toBe(false);
    expect(error.name).toBe('InternalError');
  });

  it('should accept custom code and context', () => {
    const error = new InternalError('DB down', 'DB_CONNECTION_FAILED', { host: 'localhost' });
    expect(error.code).toBe('DB_CONNECTION_FAILED');
    expect(error.context).toEqual({ host: 'localhost' });
  });
});

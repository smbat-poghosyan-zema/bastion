import { AuthenticationError } from '@bastion/auth-types';
import { ValidationError } from '@bastion/auth-types';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { normalizeError, registerErrorHandler } from '../../../src/middleware/error-handler.js';
import { createPluginTestApp } from '../../helpers/app.js';

describe('error-handler', () => {
  it('should format BastionError responses with request id', async () => {
    const app = createPluginTestApp();

    registerErrorHandler(app);

    app.get('/auth-error', async () => {
      throw new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS');
    });

    const response = await app.inject({ method: 'GET', url: '/auth-error' });

    expect(response.statusCode).toBe(401);
    expect(response.headers['x-request-id']).toBeDefined();
    expect(response.json().error.code).toBe('AUTH_INVALID_CREDENTIALS');
    expect(response.json().error.statusCode).toBe(401);

    await app.close();
  });

  it('should convert Zod errors to validation responses', async () => {
    const app = createPluginTestApp();

    registerErrorHandler(app);

    app.get('/zod-error', async () => {
      const schema = z.object({
        count: z.number().int().positive(),
      });

      schema.parse({ count: 0 });
      return { ok: true };
    });

    const response = await app.inject({ method: 'GET', url: '/zod-error' });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('REQUEST_VALIDATION_FAILED');
    expect(response.json().error.details).toHaveLength(1);

    await app.close();
  });

  it('should return generic 500 error for unknown exceptions', async () => {
    const app = createPluginTestApp();

    registerErrorHandler(app);

    app.get('/unknown-error', async () => {
      throw new Error('boom');
    });

    const response = await app.inject({ method: 'GET', url: '/unknown-error' });

    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe('INTERNAL_ERROR');
    expect(response.json().error.message).toBe('Internal server error.');

    await app.close();
  });

  it('should normalize unknown errors into internal server error shape', () => {
    const normalized = normalizeError(new Error('boom'));

    expect(normalized.statusCode).toBe(500);
    expect(normalized.code).toBe('INTERNAL_ERROR');
  });

  it('should include validation details for Bastion ValidationError instances', () => {
    const normalized = normalizeError(
      new ValidationError('bad input', [{ field: 'email', message: 'invalid' }]),
    );

    expect(normalized.statusCode).toBe(400);
    expect(normalized.details).toEqual([{ field: 'email', message: 'invalid' }]);
  });

  it('should map root zod issues to request field path', () => {
    const schema = z.string().min(3);

    const result = schema.safeParse('x');
    if (result.success) {
      throw new Error('expected schema parsing to fail');
    }

    const normalized = normalizeError(result.error);

    expect(normalized.statusCode).toBe(400);
    expect(normalized.details?.[0]?.field).toBe('request');
  });
});

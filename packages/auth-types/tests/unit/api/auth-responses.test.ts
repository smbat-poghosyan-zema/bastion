import { describe, it, expect } from 'vitest';

import {
  tokenResponseSchema,
  userInfoResponseSchema,
  errorResponseSchema,
} from '../../../src/index.js';

describe('tokenResponseSchema', () => {
  it('should accept valid token response', () => {
    const result = tokenResponseSchema.safeParse({
      accessToken: 'eyJ...',
      tokenType: 'Bearer',
      expiresIn: 900,
    });
    expect(result.success).toBe(true);
  });

  it('should accept optional refreshToken and idToken', () => {
    const result = tokenResponseSchema.safeParse({
      accessToken: 'eyJ...',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'ref...',
      idToken: 'id...',
      scope: 'openid profile',
    });
    expect(result.success).toBe(true);
  });

  it('should reject non-Bearer tokenType', () => {
    const result = tokenResponseSchema.safeParse({
      accessToken: 'eyJ...',
      tokenType: 'MAC',
      expiresIn: 900,
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing required fields', () => {
    const result = tokenResponseSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('userInfoResponseSchema', () => {
  it('should accept valid userinfo response', () => {
    const result = userInfoResponseSchema.safeParse({
      sub: '550e8400-e29b-41d4-a716-446655440000',
      email: 'user@example.com',
      emailVerified: true,
      displayName: 'Test User',
      avatarUrl: 'https://example.com/avatar.png',
      tenantId: '550e8400-e29b-41d4-a716-446655440001',
    });
    expect(result.success).toBe(true);
  });

  it('should accept null avatarUrl', () => {
    const result = userInfoResponseSchema.safeParse({
      sub: '550e8400-e29b-41d4-a716-446655440000',
      email: 'user@example.com',
      emailVerified: false,
      displayName: 'Test',
      avatarUrl: null,
      tenantId: '550e8400-e29b-41d4-a716-446655440001',
    });
    expect(result.success).toBe(true);
  });

  it('should reject missing required fields', () => {
    const result = userInfoResponseSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('errorResponseSchema', () => {
  it('should accept valid error response', () => {
    const result = errorResponseSchema.safeParse({
      error: {
        code: 'AUTH_ERROR',
        message: 'Invalid credentials',
        statusCode: 401,
      },
    });
    expect(result.success).toBe(true);
  });

  it('should accept optional details and retryAfter', () => {
    const result = errorResponseSchema.safeParse({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid input',
        statusCode: 400,
        details: [{ field: 'email', message: 'Required' }],
        retryAfter: 60,
      },
    });
    expect(result.success).toBe(true);
  });

  it('should reject missing error object', () => {
    const result = errorResponseSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

import { describe, it, expect } from 'vitest';

import {
  signInRequestSchema,
  signUpRequestSchema,
  refreshTokenRequestSchema,
  revokeTokenRequestSchema,
  logoutRequestSchema,
  authorizeRequestSchema,
} from '../../../src/index.js';

describe('signInRequestSchema', () => {
  it('should accept valid sign-in data', () => {
    const result = signInRequestSchema.safeParse({ email: 'user@example.com', password: 'pass' });
    expect(result.success).toBe(true);
  });

  it('should reject invalid email', () => {
    const result = signInRequestSchema.safeParse({ email: 'bad', password: 'pass' });
    expect(result.success).toBe(false);
  });

  it('should reject empty password', () => {
    const result = signInRequestSchema.safeParse({ email: 'user@example.com', password: '' });
    expect(result.success).toBe(false);
  });
});

describe('signUpRequestSchema', () => {
  it('should accept valid sign-up data', () => {
    const result = signUpRequestSchema.safeParse({
      email: 'user@example.com',
      password: 'securepassword1',
      displayName: 'Test User',
    });
    expect(result.success).toBe(true);
  });

  it('should reject password shorter than minimum', () => {
    const result = signUpRequestSchema.safeParse({
      email: 'user@example.com',
      password: 'short',
      displayName: 'Test',
    });
    expect(result.success).toBe(false);
  });

  it('should reject password longer than maximum', () => {
    const result = signUpRequestSchema.safeParse({
      email: 'user@example.com',
      password: 'a'.repeat(129),
      displayName: 'Test',
    });
    expect(result.success).toBe(false);
  });
});

describe('refreshTokenRequestSchema', () => {
  it('should accept valid refresh token', () => {
    const result = refreshTokenRequestSchema.safeParse({ refreshToken: 'token123' });
    expect(result.success).toBe(true);
  });

  it('should reject empty refresh token', () => {
    const result = refreshTokenRequestSchema.safeParse({ refreshToken: '' });
    expect(result.success).toBe(false);
  });
});

describe('revokeTokenRequestSchema', () => {
  it('should accept valid revoke data', () => {
    const result = revokeTokenRequestSchema.safeParse({ token: 'tok123' });
    expect(result.success).toBe(true);
  });

  it('should accept tokenTypeHint', () => {
    const result = revokeTokenRequestSchema.safeParse({
      token: 'tok123',
      tokenTypeHint: 'refresh_token',
    });
    expect(result.success).toBe(true);
  });

  it('should reject invalid tokenTypeHint', () => {
    const result = revokeTokenRequestSchema.safeParse({
      token: 'tok123',
      tokenTypeHint: 'invalid',
    });
    expect(result.success).toBe(false);
  });
});

describe('logoutRequestSchema', () => {
  it('should accept empty body', () => {
    const result = logoutRequestSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('should accept refreshToken', () => {
    const result = logoutRequestSchema.safeParse({ refreshToken: 'token' });
    expect(result.success).toBe(true);
  });
});

describe('authorizeRequestSchema', () => {
  it('should accept valid authorize data', () => {
    const result = authorizeRequestSchema.safeParse({
      responseType: 'code',
      clientId: '550e8400-e29b-41d4-a716-446655440000',
      redirectUri: 'https://example.com/callback',
      scope: 'openid profile',
      state: 'random-state',
      codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    });
    expect(result.success).toBe(true);
  });

  it('should default codeChallengeMethod to S256', () => {
    const result = authorizeRequestSchema.safeParse({
      responseType: 'code',
      clientId: '550e8400-e29b-41d4-a716-446655440000',
      redirectUri: 'https://example.com/callback',
      scope: 'openid',
      state: 'state',
      codeChallenge: 'challenge',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.codeChallengeMethod).toBe('S256');
    }
  });

  it('should reject invalid responseType', () => {
    const result = authorizeRequestSchema.safeParse({
      responseType: 'token',
      clientId: '550e8400-e29b-41d4-a716-446655440000',
      redirectUri: 'https://example.com/callback',
      scope: 'openid',
      state: 'state',
      codeChallenge: 'challenge',
    });
    expect(result.success).toBe(false);
  });

  it('should accept optional nonce', () => {
    const result = authorizeRequestSchema.safeParse({
      responseType: 'code',
      clientId: '550e8400-e29b-41d4-a716-446655440000',
      redirectUri: 'https://example.com/callback',
      scope: 'openid',
      state: 'state',
      codeChallenge: 'challenge',
      nonce: 'nonce-value',
    });
    expect(result.success).toBe(true);
  });
});

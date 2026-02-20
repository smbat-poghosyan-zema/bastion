import { describe, it, expect } from 'vitest';

import { authCodeSchema, createAuthCodeSchema, updateAuthCodeSchema } from '../../../src/index.js';

const validAuthCode = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  clientId: '550e8400-e29b-41d4-a716-446655440001',
  userId: '550e8400-e29b-41d4-a716-446655440002',
  redirectUri: 'https://example.com/callback',
  scopes: ['openid', 'profile'],
  codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  codeChallengeMethod: 'S256' as const,
  expiresAt: new Date('2024-12-31'),
  consumedAt: null,
  createdAt: new Date('2024-01-01'),
};

describe('authCodeSchema', () => {
  it('should accept valid auth code data', () => {
    const result = authCodeSchema.safeParse(validAuthCode);
    expect(result.success).toBe(true);
  });

  it('should accept both S256 and plain methods', () => {
    for (const method of ['S256', 'plain'] as const) {
      const result = authCodeSchema.safeParse({ ...validAuthCode, codeChallengeMethod: method });
      expect(result.success).toBe(true);
    }
  });

  it('should reject invalid codeChallengeMethod', () => {
    const result = authCodeSchema.safeParse({ ...validAuthCode, codeChallengeMethod: 'sha1' });
    expect(result.success).toBe(false);
  });

  it('should reject empty scopes array items', () => {
    const result = authCodeSchema.safeParse({ ...validAuthCode, scopes: [''] });
    expect(result.success).toBe(false);
  });

  it('should reject missing required fields', () => {
    const result = authCodeSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('createAuthCodeSchema', () => {
  it('should accept valid create data without id/consumedAt/createdAt', () => {
    const result = createAuthCodeSchema.safeParse({
      clientId: '550e8400-e29b-41d4-a716-446655440001',
      userId: '550e8400-e29b-41d4-a716-446655440002',
      redirectUri: 'https://example.com/callback',
      scopes: ['openid'],
      codeChallenge: 'challenge',
      codeChallengeMethod: 'S256',
      expiresAt: new Date(),
    });
    expect(result.success).toBe(true);
  });
});

describe('updateAuthCodeSchema', () => {
  it('should require consumedAt', () => {
    const result = updateAuthCodeSchema.safeParse({ consumedAt: new Date() });
    expect(result.success).toBe(true);
  });

  it('should reject empty object', () => {
    const result = updateAuthCodeSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

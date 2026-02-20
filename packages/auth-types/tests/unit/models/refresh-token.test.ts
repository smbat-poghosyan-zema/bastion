import { describe, it, expect } from 'vitest';

import {
  refreshTokenSchema,
  createRefreshTokenSchema,
  updateRefreshTokenSchema,
} from '../../../src/index.js';

const validRefreshToken = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  userId: '550e8400-e29b-41d4-a716-446655440001',
  tenantId: '550e8400-e29b-41d4-a716-446655440002',
  clientId: '550e8400-e29b-41d4-a716-446655440003',
  familyId: '550e8400-e29b-41d4-a716-446655440004',
  tokenHash: 'abc123hash',
  expiresAt: new Date('2024-12-31'),
  rotatedAt: null,
  revokedAt: null,
  revokeReason: null,
  createdAt: new Date('2024-01-01'),
};

describe('refreshTokenSchema', () => {
  it('should accept valid refresh token data', () => {
    const result = refreshTokenSchema.safeParse(validRefreshToken);
    expect(result.success).toBe(true);
  });

  it('should accept valid revoke reasons', () => {
    for (const reason of ['rotation', 'logout', 'reuse_detected', 'admin', 'expired'] as const) {
      const result = refreshTokenSchema.safeParse({
        ...validRefreshToken,
        revokedAt: new Date(),
        revokeReason: reason,
      });
      expect(result.success).toBe(true);
    }
  });

  it('should reject invalid revoke reason', () => {
    const result = refreshTokenSchema.safeParse({
      ...validRefreshToken,
      revokeReason: 'invalid',
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing required fields', () => {
    const result = refreshTokenSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('createRefreshTokenSchema', () => {
  it('should accept valid create data', () => {
    const result = createRefreshTokenSchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440001',
      tenantId: '550e8400-e29b-41d4-a716-446655440002',
      clientId: '550e8400-e29b-41d4-a716-446655440003',
      familyId: '550e8400-e29b-41d4-a716-446655440004',
      tokenHash: 'hash123',
      expiresAt: new Date('2024-12-31'),
    });
    expect(result.success).toBe(true);
  });
});

describe('updateRefreshTokenSchema', () => {
  it('should accept partial revocation data', () => {
    const result = updateRefreshTokenSchema.safeParse({
      revokedAt: new Date(),
      revokeReason: 'logout',
    });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = updateRefreshTokenSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

import { describe, it, expect } from 'vitest';

import { sessionSchema, createSessionSchema, updateSessionSchema } from '../../../src/index.js';

const validSession = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  userId: '550e8400-e29b-41d4-a716-446655440001',
  tenantId: '550e8400-e29b-41d4-a716-446655440002',
  ipAddress: '192.168.1.1',
  userAgent: 'Mozilla/5.0',
  expiresAt: new Date('2024-12-31'),
  createdAt: new Date('2024-01-01'),
  lastActiveAt: new Date('2024-01-01'),
};

describe('sessionSchema', () => {
  it('should accept valid session data', () => {
    const result = sessionSchema.safeParse(validSession);
    expect(result.success).toBe(true);
  });

  it('should reject missing required fields', () => {
    const result = sessionSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('should reject empty ipAddress', () => {
    const result = sessionSchema.safeParse({ ...validSession, ipAddress: '' });
    expect(result.success).toBe(false);
  });
});

describe('createSessionSchema', () => {
  it('should accept valid create data', () => {
    const result = createSessionSchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440001',
      tenantId: '550e8400-e29b-41d4-a716-446655440002',
      ipAddress: '10.0.0.1',
      userAgent: 'Chrome',
      expiresAt: new Date('2024-12-31'),
    });
    expect(result.success).toBe(true);
  });
});

describe('updateSessionSchema', () => {
  it('should accept partial data', () => {
    const result = updateSessionSchema.safeParse({ lastActiveAt: new Date() });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = updateSessionSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

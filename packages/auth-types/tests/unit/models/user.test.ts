import { describe, it, expect } from 'vitest';

import { userSchema, createUserSchema, updateUserSchema } from '../../../src/index.js';

const validUser = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  email: 'test@example.com',
  emailVerified: true,
  displayName: 'Test User',
  avatarUrl: 'https://example.com/avatar.png',
  status: 'active' as const,
  tenantId: '550e8400-e29b-41d4-a716-446655440001',
  metadata: { role: 'admin' },
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-02'),
};

describe('userSchema', () => {
  it('should accept valid user data', () => {
    const result = userSchema.safeParse(validUser);
    expect(result.success).toBe(true);
  });

  it('should accept null avatarUrl', () => {
    const result = userSchema.safeParse({ ...validUser, avatarUrl: null });
    expect(result.success).toBe(true);
  });

  it('should reject invalid email', () => {
    const result = userSchema.safeParse({ ...validUser, email: 'not-email' });
    expect(result.success).toBe(false);
  });

  it('should reject invalid status', () => {
    const result = userSchema.safeParse({ ...validUser, status: 'unknown' });
    expect(result.success).toBe(false);
  });

  it('should reject missing required fields', () => {
    const result = userSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('should reject invalid uuid for id', () => {
    const result = userSchema.safeParse({ ...validUser, id: 'not-a-uuid' });
    expect(result.success).toBe(false);
  });

  it('should coerce date strings to Date objects', () => {
    const result = userSchema.safeParse({ ...validUser, createdAt: '2024-01-01T00:00:00Z' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.createdAt).toBeInstanceOf(Date);
    }
  });
});

describe('createUserSchema', () => {
  it('should accept valid create data', () => {
    const result = createUserSchema.safeParse({
      email: 'test@example.com',
      displayName: 'Test',
      avatarUrl: null,
      status: 'active',
      tenantId: '550e8400-e29b-41d4-a716-446655440001',
      metadata: {},
    });
    expect(result.success).toBe(true);
  });

  it('should default emailVerified to false', () => {
    const result = createUserSchema.safeParse({
      email: 'test@example.com',
      displayName: 'Test',
      avatarUrl: null,
      status: 'active',
      tenantId: '550e8400-e29b-41d4-a716-446655440001',
      metadata: {},
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.emailVerified).toBe(false);
    }
  });

  it('should not require id, createdAt, updatedAt', () => {
    const result = createUserSchema.safeParse({
      email: 'test@example.com',
      displayName: 'Test',
      avatarUrl: null,
      status: 'active',
      tenantId: '550e8400-e29b-41d4-a716-446655440001',
    });
    expect(result.success).toBe(true);
  });
});

describe('updateUserSchema', () => {
  it('should accept partial data', () => {
    const result = updateUserSchema.safeParse({ displayName: 'Updated' });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = updateUserSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('should reject invalid email', () => {
    const result = updateUserSchema.safeParse({ email: 'not-email' });
    expect(result.success).toBe(false);
  });
});

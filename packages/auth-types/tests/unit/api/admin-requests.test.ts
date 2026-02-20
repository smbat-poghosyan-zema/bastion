import { describe, it, expect } from 'vitest';

import {
  adminCreateUserRequestSchema,
  adminUpdateUserRequestSchema,
  adminCreateTenantRequestSchema,
  adminCreateClientRequestSchema,
  adminAssignRoleRequestSchema,
} from '../../../src/index.js';

describe('adminCreateUserRequestSchema', () => {
  it('should accept valid create user data', () => {
    const result = adminCreateUserRequestSchema.safeParse({
      email: 'user@example.com',
      password: 'securepassword1',
      displayName: 'Test User',
    });
    expect(result.success).toBe(true);
  });

  it('should apply defaults for status and emailVerified', () => {
    const result = adminCreateUserRequestSchema.safeParse({
      email: 'user@example.com',
      password: 'securepassword1',
      displayName: 'Test User',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.status).toBe('active');
      expect(result.data.emailVerified).toBe(false);
    }
  });

  it('should reject short password', () => {
    const result = adminCreateUserRequestSchema.safeParse({
      email: 'user@example.com',
      password: 'short',
      displayName: 'Test',
    });
    expect(result.success).toBe(false);
  });
});

describe('adminUpdateUserRequestSchema', () => {
  it('should accept partial data', () => {
    const result = adminUpdateUserRequestSchema.safeParse({ displayName: 'Updated' });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = adminUpdateUserRequestSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('should accept nullable avatarUrl', () => {
    const result = adminUpdateUserRequestSchema.safeParse({ avatarUrl: null });
    expect(result.success).toBe(true);
  });
});

describe('adminCreateTenantRequestSchema', () => {
  it('should accept valid tenant data', () => {
    const result = adminCreateTenantRequestSchema.safeParse({
      name: 'Acme Corp',
      slug: 'acme-corp',
    });
    expect(result.success).toBe(true);
  });

  it('should apply default plan', () => {
    const result = adminCreateTenantRequestSchema.safeParse({
      name: 'Acme',
      slug: 'acme',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.plan).toBe('free');
    }
  });

  it('should reject invalid slug', () => {
    const result = adminCreateTenantRequestSchema.safeParse({
      name: 'Acme',
      slug: 'Invalid Slug!',
    });
    expect(result.success).toBe(false);
  });
});

describe('adminCreateClientRequestSchema', () => {
  it('should accept valid client data', () => {
    const result = adminCreateClientRequestSchema.safeParse({
      name: 'My App',
      type: 'web',
      redirectUris: ['https://example.com/cb'],
      allowedScopes: ['openid'],
    });
    expect(result.success).toBe(true);
  });

  it('should accept optional settings', () => {
    const result = adminCreateClientRequestSchema.safeParse({
      name: 'My App',
      type: 'spa',
      redirectUris: ['https://example.com/cb'],
      allowedScopes: ['openid'],
      settings: { dpopRequired: true },
    });
    expect(result.success).toBe(true);
  });
});

describe('adminAssignRoleRequestSchema', () => {
  it('should accept valid assignment data', () => {
    const result = adminAssignRoleRequestSchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440000',
      roleId: '550e8400-e29b-41d4-a716-446655440001',
    });
    expect(result.success).toBe(true);
  });

  it('should reject non-uuid ids', () => {
    const result = adminAssignRoleRequestSchema.safeParse({
      userId: 'not-uuid',
      roleId: 'not-uuid',
    });
    expect(result.success).toBe(false);
  });
});

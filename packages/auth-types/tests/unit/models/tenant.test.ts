import { describe, it, expect } from 'vitest';

import { tenantSchema, createTenantSchema, updateTenantSchema } from '../../../src/index.js';

const validTenant = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  name: 'Acme Corp',
  slug: 'acme-corp',
  plan: 'pro' as const,
  settings: { features: { mfa: true } },
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-02'),
};

describe('tenantSchema', () => {
  it('should accept valid tenant data', () => {
    const result = tenantSchema.safeParse(validTenant);
    expect(result.success).toBe(true);
  });

  it('should reject invalid slug format', () => {
    const result = tenantSchema.safeParse({ ...validTenant, slug: 'INVALID SLUG' });
    expect(result.success).toBe(false);
  });

  it('should reject invalid plan', () => {
    const result = tenantSchema.safeParse({ ...validTenant, plan: 'unlimited' });
    expect(result.success).toBe(false);
  });

  it('should apply default settings', () => {
    const result = tenantSchema.safeParse({ ...validTenant, settings: undefined });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.settings).toEqual({ features: {} });
    }
  });

  it('should reject missing required fields', () => {
    const result = tenantSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('createTenantSchema', () => {
  it('should accept valid create data', () => {
    const result = createTenantSchema.safeParse({
      name: 'Acme',
      slug: 'acme',
      plan: 'free',
    });
    expect(result.success).toBe(true);
  });

  it('should not require id, timestamps', () => {
    const result = createTenantSchema.safeParse({
      name: 'Acme',
      slug: 'acme',
      plan: 'free',
    });
    expect(result.success).toBe(true);
  });
});

describe('updateTenantSchema', () => {
  it('should accept partial data', () => {
    const result = updateTenantSchema.safeParse({ name: 'New Name' });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = updateTenantSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

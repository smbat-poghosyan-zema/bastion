import { describe, it, expect } from 'vitest';

import {
  paginationSchema,
  sortSchema,
  idParamSchema,
  tenantHeaderSchema,
} from '../../../src/index.js';

describe('paginationSchema', () => {
  it('should apply defaults', () => {
    const result = paginationSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.page).toBe(1);
      expect(result.data.limit).toBe(20);
    }
  });

  it('should coerce string numbers', () => {
    const result = paginationSchema.safeParse({ page: '2', limit: '50' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.page).toBe(2);
      expect(result.data.limit).toBe(50);
    }
  });

  it('should reject limit over 100', () => {
    const result = paginationSchema.safeParse({ limit: 101 });
    expect(result.success).toBe(false);
  });

  it('should reject non-positive page', () => {
    const result = paginationSchema.safeParse({ page: 0 });
    expect(result.success).toBe(false);
  });
});

describe('sortSchema', () => {
  it('should apply defaults', () => {
    const result = sortSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.sortBy).toBe('createdAt');
      expect(result.data.sortOrder).toBe('desc');
    }
  });

  it('should accept valid sort options', () => {
    const result = sortSchema.safeParse({ sortBy: 'name', sortOrder: 'asc' });
    expect(result.success).toBe(true);
  });

  it('should reject invalid sortOrder', () => {
    const result = sortSchema.safeParse({ sortOrder: 'random' });
    expect(result.success).toBe(false);
  });
});

describe('idParamSchema', () => {
  it('should accept valid UUID', () => {
    const result = idParamSchema.safeParse({ id: '550e8400-e29b-41d4-a716-446655440000' });
    expect(result.success).toBe(true);
  });

  it('should reject non-UUID', () => {
    const result = idParamSchema.safeParse({ id: 'not-a-uuid' });
    expect(result.success).toBe(false);
  });
});

describe('tenantHeaderSchema', () => {
  it('should accept valid tenant header', () => {
    const result = tenantHeaderSchema.safeParse({
      'x-tenant-id': '550e8400-e29b-41d4-a716-446655440000',
    });
    expect(result.success).toBe(true);
  });

  it('should reject non-UUID tenant id', () => {
    const result = tenantHeaderSchema.safeParse({ 'x-tenant-id': 'bad' });
    expect(result.success).toBe(false);
  });
});

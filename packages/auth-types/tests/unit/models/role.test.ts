import { describe, it, expect } from 'vitest';

import { roleSchema, createRoleSchema, updateRoleSchema } from '../../../src/index.js';

const validRole = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  tenantId: '550e8400-e29b-41d4-a716-446655440001',
  name: 'Admin',
  description: 'Administrator role',
  isSystem: false,
  createdAt: new Date('2024-01-01'),
};

describe('roleSchema', () => {
  it('should accept valid role data', () => {
    const result = roleSchema.safeParse(validRole);
    expect(result.success).toBe(true);
  });

  it('should apply default description', () => {
    const result = roleSchema.safeParse({ ...validRole, description: undefined });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.description).toBe('');
    }
  });

  it('should apply default isSystem', () => {
    const result = roleSchema.safeParse({ ...validRole, isSystem: undefined });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.isSystem).toBe(false);
    }
  });

  it('should reject missing required fields', () => {
    const result = roleSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('createRoleSchema', () => {
  it('should accept valid create data', () => {
    const result = createRoleSchema.safeParse({
      tenantId: '550e8400-e29b-41d4-a716-446655440001',
      name: 'Viewer',
    });
    expect(result.success).toBe(true);
  });
});

describe('updateRoleSchema', () => {
  it('should accept partial data', () => {
    const result = updateRoleSchema.safeParse({ name: 'Updated' });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = updateRoleSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

import { describe, it, expect } from 'vitest';

import {
  permissionSchema,
  createPermissionSchema,
  updatePermissionSchema,
} from '../../../src/index.js';

const validPermission = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  name: 'users:read',
  description: 'Read user data',
  resource: 'users',
  action: 'read' as const,
};

describe('permissionSchema', () => {
  it('should accept valid permission data', () => {
    const result = permissionSchema.safeParse(validPermission);
    expect(result.success).toBe(true);
  });

  it('should accept all valid actions', () => {
    for (const action of ['read', 'write', 'delete', 'manage'] as const) {
      const result = permissionSchema.safeParse({ ...validPermission, action });
      expect(result.success).toBe(true);
    }
  });

  it('should reject invalid action', () => {
    const result = permissionSchema.safeParse({ ...validPermission, action: 'execute' });
    expect(result.success).toBe(false);
  });

  it('should apply default description', () => {
    const result = permissionSchema.safeParse({ ...validPermission, description: undefined });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.description).toBe('');
    }
  });

  it('should reject missing required fields', () => {
    const result = permissionSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('createPermissionSchema', () => {
  it('should accept valid create data without id', () => {
    const result = createPermissionSchema.safeParse({
      name: 'users:write',
      resource: 'users',
      action: 'write',
    });
    expect(result.success).toBe(true);
  });
});

describe('updatePermissionSchema', () => {
  it('should accept partial data', () => {
    const result = updatePermissionSchema.safeParse({ description: 'Updated' });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = updatePermissionSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

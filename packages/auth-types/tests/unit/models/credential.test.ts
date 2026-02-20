import { describe, it, expect } from 'vitest';

import {
  credentialSchema,
  createCredentialSchema,
  updateCredentialSchema,
} from '../../../src/index.js';

const validCredential = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  userId: '550e8400-e29b-41d4-a716-446655440001',
  type: 'password' as const,
  data: { hash: 'argon2id$...' },
  createdAt: new Date('2024-01-01'),
  lastUsedAt: null,
};

describe('credentialSchema', () => {
  it('should accept valid credential data', () => {
    const result = credentialSchema.safeParse(validCredential);
    expect(result.success).toBe(true);
  });

  it('should accept all valid types', () => {
    for (const type of ['password', 'webauthn', 'totp', 'backup_codes'] as const) {
      const result = credentialSchema.safeParse({ ...validCredential, type });
      expect(result.success).toBe(true);
    }
  });

  it('should reject invalid type', () => {
    const result = credentialSchema.safeParse({ ...validCredential, type: 'magic_link' });
    expect(result.success).toBe(false);
  });

  it('should accept lastUsedAt as a date', () => {
    const result = credentialSchema.safeParse({ ...validCredential, lastUsedAt: new Date() });
    expect(result.success).toBe(true);
  });

  it('should reject missing required fields', () => {
    const result = credentialSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('createCredentialSchema', () => {
  it('should accept valid create data', () => {
    const result = createCredentialSchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440001',
      type: 'totp',
      data: { secret: 'base32secret' },
    });
    expect(result.success).toBe(true);
  });
});

describe('updateCredentialSchema', () => {
  it('should accept partial update', () => {
    const result = updateCredentialSchema.safeParse({ lastUsedAt: new Date() });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = updateCredentialSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

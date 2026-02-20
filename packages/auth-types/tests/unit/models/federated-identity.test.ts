import { describe, it, expect } from 'vitest';

import {
  federatedIdentitySchema,
  createFederatedIdentitySchema,
  updateFederatedIdentitySchema,
  socialProviderSchema,
  SUPPORTED_SOCIAL_PROVIDERS,
} from '../../../src/index.js';

const validFederatedIdentity = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  userId: '550e8400-e29b-41d4-a716-446655440001',
  tenantId: '550e8400-e29b-41d4-a716-446655440002',
  provider: 'google' as const,
  providerSubjectId: '1234567890',
  providerEmail: 'user@gmail.com',
  providerDisplayName: 'Test User',
  providerAvatarUrl: 'https://example.com/photo.jpg',
  metadata: { locale: 'en' },
  lastUsedAt: null,
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
};

describe('SUPPORTED_SOCIAL_PROVIDERS', () => {
  it('should include google', () => {
    expect(SUPPORTED_SOCIAL_PROVIDERS).toContain('google');
  });

  it('should be a readonly array', () => {
    expect(Array.isArray(SUPPORTED_SOCIAL_PROVIDERS)).toBe(true);
  });
});

describe('socialProviderSchema', () => {
  it('should accept google', () => {
    const result = socialProviderSchema.safeParse('google');
    expect(result.success).toBe(true);
  });

  it('should reject unsupported provider facebook', () => {
    const result = socialProviderSchema.safeParse('facebook');
    expect(result.success).toBe(false);
  });

  it('should reject empty string', () => {
    const result = socialProviderSchema.safeParse('');
    expect(result.success).toBe(false);
  });
});

describe('federatedIdentitySchema', () => {
  it('should accept valid federated identity data', () => {
    const result = federatedIdentitySchema.safeParse(validFederatedIdentity);
    expect(result.success).toBe(true);
  });

  it('should accept null providerEmail', () => {
    const result = federatedIdentitySchema.safeParse({
      ...validFederatedIdentity,
      providerEmail: null,
    });
    expect(result.success).toBe(true);
  });

  it('should accept null providerDisplayName', () => {
    const result = federatedIdentitySchema.safeParse({
      ...validFederatedIdentity,
      providerDisplayName: null,
    });
    expect(result.success).toBe(true);
  });

  it('should accept null providerAvatarUrl', () => {
    const result = federatedIdentitySchema.safeParse({
      ...validFederatedIdentity,
      providerAvatarUrl: null,
    });
    expect(result.success).toBe(true);
  });

  it('should accept lastUsedAt as a date', () => {
    const result = federatedIdentitySchema.safeParse({
      ...validFederatedIdentity,
      lastUsedAt: new Date(),
    });
    expect(result.success).toBe(true);
  });

  it('should reject invalid provider', () => {
    const result = federatedIdentitySchema.safeParse({
      ...validFederatedIdentity,
      provider: 'twitter',
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing required fields', () => {
    const result = federatedIdentitySchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('should reject invalid email format for providerEmail', () => {
    const result = federatedIdentitySchema.safeParse({
      ...validFederatedIdentity,
      providerEmail: 'not-an-email',
    });
    expect(result.success).toBe(false);
  });

  it('should reject invalid URL for providerAvatarUrl', () => {
    const result = federatedIdentitySchema.safeParse({
      ...validFederatedIdentity,
      providerAvatarUrl: 'not-a-url',
    });
    expect(result.success).toBe(false);
  });

  it('should default metadata to empty object when omitted', () => {
    const data = { ...validFederatedIdentity };
    delete (data as Record<string, unknown>)['metadata'];
    const result = federatedIdentitySchema.safeParse(data);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.metadata).toEqual({});
    }
  });

  it('should reject empty providerSubjectId', () => {
    const result = federatedIdentitySchema.safeParse({
      ...validFederatedIdentity,
      providerSubjectId: '',
    });
    expect(result.success).toBe(false);
  });

  it('should reject providerSubjectId longer than 255 characters', () => {
    const result = federatedIdentitySchema.safeParse({
      ...validFederatedIdentity,
      providerSubjectId: 'a'.repeat(256),
    });
    expect(result.success).toBe(false);
  });
});

describe('createFederatedIdentitySchema', () => {
  it('should accept valid create data', () => {
    const result = createFederatedIdentitySchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440001',
      tenantId: '550e8400-e29b-41d4-a716-446655440002',
      provider: 'google',
      providerSubjectId: '1234567890',
      providerEmail: 'user@gmail.com',
      providerDisplayName: 'Test User',
      providerAvatarUrl: 'https://example.com/photo.jpg',
      metadata: { locale: 'en' },
    });
    expect(result.success).toBe(true);
  });

  it('should not require id, createdAt, updatedAt, or lastUsedAt', () => {
    const result = createFederatedIdentitySchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440001',
      tenantId: '550e8400-e29b-41d4-a716-446655440002',
      provider: 'google',
      providerSubjectId: '1234567890',
      providerEmail: null,
      providerDisplayName: null,
      providerAvatarUrl: null,
    });
    expect(result.success).toBe(true);
  });
});

describe('updateFederatedIdentitySchema', () => {
  it('should accept partial update with lastUsedAt', () => {
    const result = updateFederatedIdentitySchema.safeParse({
      lastUsedAt: new Date(),
    });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = updateFederatedIdentitySchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('should accept metadata update', () => {
    const result = updateFederatedIdentitySchema.safeParse({
      metadata: { locale: 'fr' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept providerEmail update', () => {
    const result = updateFederatedIdentitySchema.safeParse({
      providerEmail: 'new@example.com',
    });
    expect(result.success).toBe(true);
  });

  it('should accept providerDisplayName update', () => {
    const result = updateFederatedIdentitySchema.safeParse({
      providerDisplayName: 'New Name',
    });
    expect(result.success).toBe(true);
  });

  it('should accept providerAvatarUrl update', () => {
    const result = updateFederatedIdentitySchema.safeParse({
      providerAvatarUrl: 'https://example.com/new-photo.jpg',
    });
    expect(result.success).toBe(true);
  });
});

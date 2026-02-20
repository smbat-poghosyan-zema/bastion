import { describe, it, expect } from 'vitest';

import {
  clientAppSchema,
  clientAppSettingsSchema,
  createClientAppSchema,
  updateClientAppSchema,
} from '../../../src/index.js';

const validClientApp = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  clientSecret: 'secret123',
  name: 'My App',
  type: 'web' as const,
  redirectUris: ['https://example.com/callback'],
  allowedScopes: ['openid', 'profile'],
  tenantId: '550e8400-e29b-41d4-a716-446655440001',
  settings: {
    refreshTokenEnabled: true,
    refreshTokenTTL: 604800,
    accessTokenTTL: 900,
    dpopRequired: false,
    mfaRequired: false,
    allowedGrantTypes: ['authorization_code', 'refresh_token'] as const,
  },
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-02'),
};

describe('clientAppSettingsSchema', () => {
  it('should apply defaults for all fields', () => {
    const result = clientAppSettingsSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.refreshTokenEnabled).toBe(true);
      expect(result.data.refreshTokenTTL).toBe(604800);
      expect(result.data.accessTokenTTL).toBe(900);
      expect(result.data.dpopRequired).toBe(false);
      expect(result.data.mfaRequired).toBe(false);
      expect(result.data.allowedGrantTypes).toEqual(['authorization_code', 'refresh_token']);
    }
  });

  it('should accept valid settings', () => {
    const result = clientAppSettingsSchema.safeParse(validClientApp.settings);
    expect(result.success).toBe(true);
  });
});

describe('clientAppSchema', () => {
  it('should accept valid client app data', () => {
    const result = clientAppSchema.safeParse(validClientApp);
    expect(result.success).toBe(true);
  });

  it('should allow clientSecret to be omitted', () => {
    const { clientSecret: _, ...withoutSecret } = validClientApp;
    const result = clientAppSchema.safeParse(withoutSecret);
    expect(result.success).toBe(true);
  });

  it('should reject invalid type', () => {
    const result = clientAppSchema.safeParse({ ...validClientApp, type: 'desktop' });
    expect(result.success).toBe(false);
  });

  it('should accept all valid types', () => {
    for (const type of ['web', 'spa', 'mobile', 'service'] as const) {
      const result = clientAppSchema.safeParse({ ...validClientApp, type });
      expect(result.success).toBe(true);
    }
  });

  it('should reject invalid redirect URI', () => {
    const result = clientAppSchema.safeParse({ ...validClientApp, redirectUris: ['not-a-url'] });
    expect(result.success).toBe(false);
  });

  it('should reject missing required fields', () => {
    const result = clientAppSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('createClientAppSchema', () => {
  it('should accept valid create data', () => {
    const result = createClientAppSchema.safeParse({
      name: 'App',
      type: 'spa',
      redirectUris: ['https://app.com/cb'],
      allowedScopes: ['openid'],
      tenantId: '550e8400-e29b-41d4-a716-446655440001',
      settings: {},
    });
    expect(result.success).toBe(true);
  });
});

describe('updateClientAppSchema', () => {
  it('should accept partial data', () => {
    const result = updateClientAppSchema.safeParse({ name: 'Updated App' });
    expect(result.success).toBe(true);
  });

  it('should accept empty object', () => {
    const result = updateClientAppSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

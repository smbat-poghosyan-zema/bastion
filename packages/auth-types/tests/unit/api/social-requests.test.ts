import { describe, it, expect } from 'vitest';

import {
  socialAuthorizeRequestSchema,
  socialCallbackQuerySchema,
  socialExchangeTicketRequestSchema,
  socialAuthorizeResponseSchema,
  linkedSocialAccountSchema,
  linkedAccountsResponseSchema,
} from '../../../src/index.js';

describe('socialAuthorizeRequestSchema', () => {
  it('should accept valid authorize request', () => {
    const result = socialAuthorizeRequestSchema.safeParse({
      provider: 'google',
    });
    expect(result.success).toBe(true);
  });

  it('should accept authorize request with optional redirectUri', () => {
    const result = socialAuthorizeRequestSchema.safeParse({
      provider: 'google',
      redirectUri: 'http://localhost:3000/callback',
    });
    expect(result.success).toBe(true);
  });

  it('should reject unsupported provider', () => {
    const result = socialAuthorizeRequestSchema.safeParse({
      provider: 'github',
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing provider', () => {
    const result = socialAuthorizeRequestSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('should reject invalid redirectUri format', () => {
    const result = socialAuthorizeRequestSchema.safeParse({
      provider: 'google',
      redirectUri: 'not-a-url',
    });
    expect(result.success).toBe(false);
  });
});

describe('socialCallbackQuerySchema', () => {
  it('should accept valid callback query', () => {
    const result = socialCallbackQuerySchema.safeParse({
      code: 'authorization-code-123',
      state: 'state-value-456',
    });
    expect(result.success).toBe(true);
  });

  it('should reject missing code', () => {
    const result = socialCallbackQuerySchema.safeParse({
      state: 'state-value',
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing state', () => {
    const result = socialCallbackQuerySchema.safeParse({
      code: 'auth-code',
    });
    expect(result.success).toBe(false);
  });

  it('should reject empty code', () => {
    const result = socialCallbackQuerySchema.safeParse({
      code: '',
      state: 'state-value',
    });
    expect(result.success).toBe(false);
  });
});

describe('socialExchangeTicketRequestSchema', () => {
  it('should accept valid ticket', () => {
    const result = socialExchangeTicketRequestSchema.safeParse({
      ticket: 'ticket-abc-123',
    });
    expect(result.success).toBe(true);
  });

  it('should reject missing ticket', () => {
    const result = socialExchangeTicketRequestSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('should reject empty ticket', () => {
    const result = socialExchangeTicketRequestSchema.safeParse({
      ticket: '',
    });
    expect(result.success).toBe(false);
  });
});

describe('socialAuthorizeResponseSchema', () => {
  it('should accept valid response', () => {
    const result = socialAuthorizeResponseSchema.safeParse({
      redirectUrl: 'https://accounts.google.com/o/oauth2/auth?client_id=abc',
    });
    expect(result.success).toBe(true);
  });

  it('should reject invalid URL', () => {
    const result = socialAuthorizeResponseSchema.safeParse({
      redirectUrl: 'not-a-url',
    });
    expect(result.success).toBe(false);
  });
});

describe('linkedSocialAccountSchema', () => {
  it('should accept valid linked account', () => {
    const result = linkedSocialAccountSchema.safeParse({
      id: '550e8400-e29b-41d4-a716-446655440000',
      provider: 'google',
      providerEmail: 'user@gmail.com',
      createdAt: new Date('2024-01-01'),
      lastUsedAt: null,
    });
    expect(result.success).toBe(true);
  });

  it('should accept null providerEmail', () => {
    const result = linkedSocialAccountSchema.safeParse({
      id: '550e8400-e29b-41d4-a716-446655440000',
      provider: 'google',
      providerEmail: null,
      createdAt: new Date('2024-01-01'),
      lastUsedAt: null,
    });
    expect(result.success).toBe(true);
  });
});

describe('linkedAccountsResponseSchema', () => {
  it('should accept valid response with accounts', () => {
    const result = linkedAccountsResponseSchema.safeParse({
      accounts: [
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          provider: 'google',
          providerEmail: 'user@gmail.com',
          createdAt: new Date('2024-01-01'),
          lastUsedAt: null,
        },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('should accept empty accounts array', () => {
    const result = linkedAccountsResponseSchema.safeParse({
      accounts: [],
    });
    expect(result.success).toBe(true);
  });
});

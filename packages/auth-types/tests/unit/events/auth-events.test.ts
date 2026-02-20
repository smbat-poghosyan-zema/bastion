import { describe, it, expect } from 'vitest';

import { authEventSchema } from '../../../src/index.js';

const baseEvent = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  timestamp: new Date('2024-01-01'),
  tenantId: '550e8400-e29b-41d4-a716-446655440001',
  userId: '550e8400-e29b-41d4-a716-446655440002',
};

describe('authEventSchema', () => {
  it('should accept user.signed_in event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'user.signed_in',
      payload: { sessionId: '550e8400-e29b-41d4-a716-446655440003' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept user.signed_up event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'user.signed_up',
      payload: { email: 'user@example.com' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept user.signed_out event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'user.signed_out',
      payload: { sessionId: '550e8400-e29b-41d4-a716-446655440003' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept token.refreshed event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'token.refreshed',
      payload: { familyId: '550e8400-e29b-41d4-a716-446655440003' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept token.revoked event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'token.revoked',
      payload: { reason: 'logout' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept mfa.enrolled event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'mfa.enrolled',
      payload: { method: 'totp' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept mfa.verified event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'mfa.verified',
      payload: { method: 'webauthn' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept password.changed event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'password.changed',
      payload: {},
    });
    expect(result.success).toBe(true);
  });

  it('should accept password.reset_requested event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'password.reset_requested',
      payload: { email: 'user@example.com' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept password.reset_completed event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'password.reset_completed',
      payload: {},
    });
    expect(result.success).toBe(true);
  });

  it('should accept email.verification_sent event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'email.verification_sent',
      payload: { email: 'user@example.com' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept email.verified event', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'email.verified',
      payload: { email: 'user@example.com' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept null userId', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      userId: null,
      type: 'user.signed_up',
      payload: { email: 'user@example.com' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept optional ipAddress', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      ipAddress: '192.168.1.1',
      type: 'user.signed_in',
      payload: { sessionId: '550e8400-e29b-41d4-a716-446655440003' },
    });
    expect(result.success).toBe(true);
  });

  it('should reject unknown event type', () => {
    const result = authEventSchema.safeParse({
      ...baseEvent,
      type: 'unknown.event',
      payload: {},
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing required fields', () => {
    const result = authEventSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

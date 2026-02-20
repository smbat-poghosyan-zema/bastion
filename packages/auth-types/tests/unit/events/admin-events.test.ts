import { describe, it, expect } from 'vitest';

import { adminEventSchema } from '../../../src/index.js';

const baseEvent = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  timestamp: new Date('2024-01-01'),
  tenantId: '550e8400-e29b-41d4-a716-446655440001',
  actorId: '550e8400-e29b-41d4-a716-446655440002',
};

describe('adminEventSchema', () => {
  it('should accept admin.user.created event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.user.created',
      payload: { userId: '550e8400-e29b-41d4-a716-446655440003', email: 'user@example.com' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.user.updated event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.user.updated',
      payload: { userId: '550e8400-e29b-41d4-a716-446655440003', changes: { name: 'new' } },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.user.deleted event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.user.deleted',
      payload: { userId: '550e8400-e29b-41d4-a716-446655440003' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.tenant.created event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.tenant.created',
      payload: { tenantId: '550e8400-e29b-41d4-a716-446655440003', slug: 'acme' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.tenant.updated event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.tenant.updated',
      payload: { tenantId: '550e8400-e29b-41d4-a716-446655440003', changes: { plan: 'pro' } },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.tenant.deleted event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.tenant.deleted',
      payload: { tenantId: '550e8400-e29b-41d4-a716-446655440003' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.role.created event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.role.created',
      payload: { roleId: '550e8400-e29b-41d4-a716-446655440003', name: 'Admin' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.role.updated event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.role.updated',
      payload: { roleId: '550e8400-e29b-41d4-a716-446655440003', changes: {} },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.role.deleted event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.role.deleted',
      payload: { roleId: '550e8400-e29b-41d4-a716-446655440003' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.client.created event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.client.created',
      payload: { clientId: '550e8400-e29b-41d4-a716-446655440003', name: 'App' },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.client.updated event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.client.updated',
      payload: { clientId: '550e8400-e29b-41d4-a716-446655440003', changes: {} },
    });
    expect(result.success).toBe(true);
  });

  it('should accept admin.client.deleted event', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.client.deleted',
      payload: { clientId: '550e8400-e29b-41d4-a716-446655440003' },
    });
    expect(result.success).toBe(true);
  });

  it('should reject unknown event type', () => {
    const result = adminEventSchema.safeParse({
      ...baseEvent,
      type: 'admin.unknown',
      payload: {},
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing required fields', () => {
    const result = adminEventSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

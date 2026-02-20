import { describe, it, expect } from 'vitest';

import { auditLogSchema, createAuditLogSchema } from '../../../src/index.js';

const validAuditLog = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  tenantId: '550e8400-e29b-41d4-a716-446655440001',
  userId: '550e8400-e29b-41d4-a716-446655440002',
  action: 'user.sign_in',
  resource: 'session',
  resourceId: '550e8400-e29b-41d4-a716-446655440003',
  outcome: 'success' as const,
  metadata: { ip: '192.168.1.1' },
  ipAddress: '192.168.1.1',
  userAgent: 'Mozilla/5.0',
  timestamp: new Date('2024-01-01'),
};

describe('auditLogSchema', () => {
  it('should accept valid audit log data', () => {
    const result = auditLogSchema.safeParse(validAuditLog);
    expect(result.success).toBe(true);
  });

  it('should accept null userId', () => {
    const result = auditLogSchema.safeParse({ ...validAuditLog, userId: null });
    expect(result.success).toBe(true);
  });

  it('should accept null resourceId', () => {
    const result = auditLogSchema.safeParse({ ...validAuditLog, resourceId: null });
    expect(result.success).toBe(true);
  });

  it('should accept both outcomes', () => {
    for (const outcome of ['success', 'failure'] as const) {
      const result = auditLogSchema.safeParse({ ...validAuditLog, outcome });
      expect(result.success).toBe(true);
    }
  });

  it('should reject invalid outcome', () => {
    const result = auditLogSchema.safeParse({ ...validAuditLog, outcome: 'pending' });
    expect(result.success).toBe(false);
  });

  it('should apply default metadata', () => {
    const result = auditLogSchema.safeParse({ ...validAuditLog, metadata: undefined });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.metadata).toEqual({});
    }
  });

  it('should reject missing required fields', () => {
    const result = auditLogSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('createAuditLogSchema', () => {
  it('should accept valid create data without id', () => {
    const { id: _, ...createData } = validAuditLog;
    const result = createAuditLogSchema.safeParse(createData);
    expect(result.success).toBe(true);
  });
});

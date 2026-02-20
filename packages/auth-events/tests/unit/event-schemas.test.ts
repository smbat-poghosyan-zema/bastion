import { ValidationError } from '@bastion/auth-types';
import { describe, expect, it } from 'vitest';

import { deserializeEvent, serializeEvent } from '../../src/event-schemas.js';
import type { BastionEvent } from '../../src/event-schemas.js';

const VALID_AUTH_EVENT: BastionEvent = {
  id: '11111111-1111-4111-8111-111111111111',
  timestamp: new Date('2026-01-01T00:00:00.000Z'),
  tenantId: '22222222-2222-4222-8222-222222222222',
  userId: '33333333-3333-4333-8333-333333333333',
  type: 'user.signed_in',
  payload: {
    sessionId: '44444444-4444-4444-8444-444444444444',
  },
};

const VALID_ADMIN_EVENT: BastionEvent = {
  id: '55555555-5555-4555-8555-555555555555',
  timestamp: new Date('2026-01-02T00:00:00.000Z'),
  tenantId: '66666666-6666-4666-8666-666666666666',
  actorId: '77777777-7777-4777-8777-777777777777',
  type: 'admin.user.created',
  payload: {
    userId: '88888888-8888-4888-8888-888888888888',
    email: 'new.user@example.com',
  },
};

describe('event-schemas', () => {
  describe('serializeEvent', () => {
    it('should serialize a validated event when given a valid auth event', () => {
      const serialized = serializeEvent(VALID_AUTH_EVENT);

      expect(serialized).toContain('"type":"user.signed_in"');
      expect(serialized).toContain('"timestamp":"2026-01-01T00:00:00.000Z"');
    });

    it('should serialize a validated event when given a valid admin event', () => {
      const serialized = serializeEvent(VALID_ADMIN_EVENT);

      expect(serialized).toContain('"type":"admin.user.created"');
      expect(serialized).toContain('"timestamp":"2026-01-02T00:00:00.000Z"');
    });

    it('should throw ValidationError when event payload fails schema validation', () => {
      const invalidEvent: BastionEvent = {
        ...VALID_AUTH_EVENT,
        tenantId: 'not-a-uuid',
      };

      expect(() => serializeEvent(invalidEvent)).toThrow(ValidationError);
      expect(() => serializeEvent(invalidEvent)).toThrow(
        expect.objectContaining({ code: 'EVENT_VALIDATION_ERROR' }),
      );
    });
  });

  describe('deserializeEvent', () => {
    it('should deserialize and validate an auth event when given valid serialized data', () => {
      const serialized = serializeEvent(VALID_AUTH_EVENT);
      const parsed = deserializeEvent(serialized);

      expect(parsed.type).toBe('user.signed_in');
      expect(parsed.timestamp).toBeInstanceOf(Date);
    });

    it('should deserialize and validate an admin event when given valid serialized data', () => {
      const serialized = serializeEvent(VALID_ADMIN_EVENT);
      const parsed = deserializeEvent(serialized);

      expect(parsed.type).toBe('admin.user.created');
      expect(parsed.timestamp).toBeInstanceOf(Date);
    });

    it('should throw ValidationError when serialized payload is not valid JSON', () => {
      expect(() => deserializeEvent('{invalid-json')).toThrow(ValidationError);
      expect(() => deserializeEvent('{invalid-json')).toThrow(
        expect.objectContaining({ code: 'EVENT_INVALID_JSON' }),
      );
    });

    it('should throw ValidationError when serialized payload fails schema validation', () => {
      const invalidSerialized = JSON.stringify({
        id: '11111111-1111-4111-8111-111111111111',
        timestamp: '2026-01-01T00:00:00.000Z',
        type: 'user.signed_in',
        payload: {},
      });

      expect(() => deserializeEvent(invalidSerialized)).toThrow(ValidationError);
      expect(() => deserializeEvent(invalidSerialized)).toThrow(
        expect.objectContaining({ code: 'EVENT_VALIDATION_ERROR' }),
      );
    });
  });
});

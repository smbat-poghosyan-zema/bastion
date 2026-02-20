import { describe, it, expect } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';

import {
  signSessionId,
  parseSignedSessionId,
  getSessionCookieOptions,
} from '../../../src/sessions/session-cookie.js';

const TEST_SECRET = 'super-secret-key-for-testing-purposes-only';

describe('signSessionId', () => {
  it('should return a string with sessionId and signature separated by a dot', () => {
    const signed = signSessionId('session-123', TEST_SECRET);
    const parts = signed.split('.');
    expect(parts).toHaveLength(2);
    expect(parts[0]).toBe('session-123');
    expect(parts[1]).toBeTruthy();
  });

  it('should produce a base64url-encoded signature', () => {
    const signed = signSessionId('session-123', TEST_SECRET);
    const signature = signed.split('.')[1];
    expect(signature).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('should produce different signatures for different session IDs', () => {
    const signed1 = signSessionId('session-1', TEST_SECRET);
    const signed2 = signSessionId('session-2', TEST_SECRET);
    const sig1 = signed1.split('.')[1];
    const sig2 = signed2.split('.')[1];
    expect(sig1).not.toBe(sig2);
  });

  it('should produce different signatures for different secrets', () => {
    const signed1 = signSessionId('session-123', 'secret-one');
    const signed2 = signSessionId('session-123', 'secret-two');
    const sig1 = signed1.split('.')[1];
    const sig2 = signed2.split('.')[1];
    expect(sig1).not.toBe(sig2);
  });

  it('should produce consistent signatures for the same inputs', () => {
    const signed1 = signSessionId('session-123', TEST_SECRET);
    const signed2 = signSessionId('session-123', TEST_SECRET);
    expect(signed1).toBe(signed2);
  });
});

describe('parseSignedSessionId', () => {
  it('should return Ok with the session ID for a valid signed value', () => {
    const signed = signSessionId('my-session-id', TEST_SECRET);
    const result = parseSignedSessionId(signed, TEST_SECRET);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe('my-session-id');
    }
  });

  it('should return Err when signature is tampered with', () => {
    const signed = signSessionId('session-123', TEST_SECRET);
    const tampered = signed.slice(0, -1) + 'X';
    const result = parseSignedSessionId(tampered, TEST_SECRET);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('SESSION_COOKIE_TAMPERED');
    }
  });

  it('should return Err when wrong secret is used for verification', () => {
    const signed = signSessionId('session-123', TEST_SECRET);
    const result = parseSignedSessionId(signed, 'wrong-secret');
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('SESSION_COOKIE_TAMPERED');
    }
  });

  it('should return Err when no separator is present', () => {
    const result = parseSignedSessionId('no-separator-here', TEST_SECRET);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('SESSION_COOKIE_INVALID');
    }
  });

  it('should return Err when session ID part is empty', () => {
    const result = parseSignedSessionId('.some-signature', TEST_SECRET);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('SESSION_COOKIE_INVALID');
    }
  });

  it('should return Err when signature part is empty', () => {
    const result = parseSignedSessionId('session-id.', TEST_SECRET);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('SESSION_COOKIE_INVALID');
    }
  });

  it('should handle session IDs that contain dots by using lastIndexOf', () => {
    const sessionId = 'session.with.dots';
    const signed = signSessionId(sessionId, TEST_SECRET);
    const result = parseSignedSessionId(signed, TEST_SECRET);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe(sessionId);
    }
  });
});

describe('getSessionCookieOptions', () => {
  it('should return secure defaults matching COOKIE_DEFAULTS', () => {
    const options = getSessionCookieOptions();
    expect(options.name).toBe('bastion_sid');
    expect(options.httpOnly).toBe(true);
    expect(options.secure).toBe(true);
    expect(options.sameSite).toBe('lax');
    expect(options.path).toBe('/');
    expect(options.maxAge).toBe(86400);
  });

  it('should not include domain when not specified', () => {
    const options = getSessionCookieOptions();
    expect(options.domain).toBeUndefined();
  });

  it('should include domain when specified', () => {
    const options = getSessionCookieOptions('example.com');
    expect(options.domain).toBe('example.com');
  });
});

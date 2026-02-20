import { createHash } from 'node:crypto';

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';

import { isPasswordBreached } from '../../../src/passwords/breach-check.js';

describe('isPasswordBreached', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should return true when password hash suffix is found in HIBP response', async () => {
    const password = 'password123';
    const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
    const suffix = sha1.substring(5);

    const mockResponse = {
      ok: true,
      text: vi.fn().mockResolvedValue(`${suffix}:42\nABCDEF1234567890ABCDE1234567890ABCDE:10\n`),
    };
    vi.mocked(fetch).mockResolvedValue(mockResponse as unknown as Response);

    const result = await isPasswordBreached(password);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe(true);
    }
  });

  it('should return false when password hash suffix is not found in HIBP response', async () => {
    const mockResponse = {
      ok: true,
      text: vi
        .fn()
        .mockResolvedValue(
          'ABCDEF1234567890ABCDE1234567890ABCDE:5\n1111111111111111111111111111111111111:2\n',
        ),
    };
    vi.mocked(fetch).mockResolvedValue(mockResponse as unknown as Response);

    const result = await isPasswordBreached('UniqueP@ssw0rd!XYZ');

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe(false);
    }
  });

  it('should return Err when HIBP API returns non-OK status', async () => {
    const mockResponse = { ok: false, status: 503 };
    vi.mocked(fetch).mockResolvedValue(mockResponse as unknown as Response);

    const result = await isPasswordBreached('password');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('BREACH_CHECK_API_ERROR');
    }
  });

  it('should return Err when fetch throws a network error', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('Network error'));

    const result = await isPasswordBreached('password');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('BREACH_CHECK_FAILED');
    }
  });

  it('should return Err on timeout', async () => {
    const timeoutError = new DOMException('The operation was aborted.', 'TimeoutError');
    vi.mocked(fetch).mockRejectedValue(timeoutError);

    const result = await isPasswordBreached('password');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('BREACH_CHECK_TIMEOUT');
    }
  });

  it('should use custom API base URL when configured', async () => {
    const mockResponse = {
      ok: true,
      text: vi.fn().mockResolvedValue('AAAA:1\n'),
    };
    vi.mocked(fetch).mockResolvedValue(mockResponse as unknown as Response);

    await isPasswordBreached('password', {
      apiBaseUrl: 'https://custom-hibp.example.com',
      timeoutMs: 3000,
    });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('https://custom-hibp.example.com/range/'),
      expect.any(Object),
    );
  });
});

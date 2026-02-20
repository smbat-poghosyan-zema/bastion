import { describe, it, expect, vi, beforeEach } from 'vitest';

import { BastionApiError } from '../../src/errors.js';

import type { JWTPayload } from 'jose';

const mockJwtVerify = vi.fn();

vi.mock('jose', async (importOriginal) => {
  const original = await importOriginal<typeof import('jose')>();
  return {
    ...original,
    jwtVerify: mockJwtVerify,
    createRemoteJWKSet: vi.fn().mockReturnValue(vi.fn()),
  };
});

// WHY: Must import after vi.mock so the mock is in effect
const { createBastionClient } = await import('../../src/client.js');

const BASE_URL = 'https://auth.example.com';
const TENANT_ID = 'tenant-123';
const VERIFY_CONFIG = {
  jwksUrl: 'https://auth.example.com/.well-known/jwks.json',
  issuer: 'https://auth.example.com',
  audience: 'bastion-api',
};

const VALID_PAYLOAD: JWTPayload = {
  sub: 'user-123',
  iss: 'https://auth.example.com',
  aud: 'bastion-api',
  exp: Math.floor(Date.now() / 1000) + 3600,
  iat: Math.floor(Date.now() / 1000),
};

describe('createBastionClient.verifyAccessToken', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return verified payload when token is valid', async () => {
    mockJwtVerify.mockResolvedValue({
      payload: VALID_PAYLOAD,
      protectedHeader: { alg: 'ES256' },
    });

    const client = createBastionClient({
      baseUrl: BASE_URL,
      tenantId: TENANT_ID,
      fetch: vi.fn() as typeof globalThis.fetch,
    });

    const result = await client.verifyAccessToken('valid-jwt', VERIFY_CONFIG);

    expect(result.payload).toEqual(VALID_PAYLOAD);
    expect(result.protectedHeader).toEqual({ alg: 'ES256' });
  });

  it('should throw BastionApiError when token verification fails with Error', async () => {
    mockJwtVerify.mockRejectedValue(new Error('JWT expired'));

    const client = createBastionClient({
      baseUrl: BASE_URL,
      tenantId: TENANT_ID,
      fetch: vi.fn() as typeof globalThis.fetch,
    });

    try {
      await client.verifyAccessToken('expired-jwt', VERIFY_CONFIG);
      expect.fail('Should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(BastionApiError);
      const apiError = error as BastionApiError;
      expect(apiError.code).toBe('TOKEN_VERIFICATION_FAILED');
      expect(apiError.statusCode).toBe(401);
      expect(apiError.message).toBe('JWT expired');
    }
  });

  it('should throw BastionApiError with generic message when non-Error is thrown', async () => {
    mockJwtVerify.mockRejectedValue('unknown-error');

    const client = createBastionClient({
      baseUrl: BASE_URL,
      tenantId: TENANT_ID,
      fetch: vi.fn() as typeof globalThis.fetch,
    });

    try {
      await client.verifyAccessToken('bad-jwt', VERIFY_CONFIG);
      expect.fail('Should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(BastionApiError);
      const apiError = error as BastionApiError;
      expect(apiError.message).toBe('Token verification failed');
    }
  });
});

import { describe, it, expect, vi, afterEach } from 'vitest';
import { decodeJwt, decodeProtectedHeader, SignJWT } from 'jose';
import { isOk, isErr } from '@bastion/auth-types';

import { generateES256KeyPair, buildJWKS } from '../../../src/tokens/signing-keys.js';
import { createAccessToken } from '../../../src/tokens/access-token.js';
import { createIdToken, verifyIdToken, computeAtHash } from '../../../src/tokens/id-token.js';
import type { IdTokenClaims } from '../../../src/tokens/id-token.js';

describe('id-token', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const TEST_ISSUER = 'https://auth.example.com';
  const TEST_AUDIENCE = 'client-app-1';
  const TEST_CLAIMS: IdTokenClaims = {
    sub: 'user-123',
    email: 'user@example.com',
    name: 'Test User',
    tenant_id: 'tenant-456',
    nonce: 'nonce-abc',
  };

  async function setupKeys() {
    const kpResult = await generateES256KeyPair('id-test-key');
    if (!isOk(kpResult)) throw new Error('keygen failed');
    const jwksResult = await buildJWKS([kpResult.value]);
    if (!isOk(jwksResult)) throw new Error('jwks failed');
    return { keyPair: kpResult.value, jwks: jwksResult.value };
  }

  async function createTestAccessToken(keyPair: Awaited<ReturnType<typeof setupKeys>>['keyPair']) {
    const result = await createAccessToken(
      { sub: 'user-123', tenant_id: 'tenant-456', scopes: ['openid'] },
      keyPair,
      TEST_ISSUER,
      'at-jti-1',
    );
    if (!isOk(result)) throw new Error('access token create failed');
    return result.value;
  }

  describe('computeAtHash', () => {
    it('should compute a base64url-encoded left-half SHA-256 hash', () => {
      const hash = computeAtHash('some-access-token');
      // Base64url: no +, /, or = padding
      expect(hash).toMatch(/^[A-Za-z0-9_-]+$/);
      // SHA-256 is 32 bytes, left half is 16 bytes, base64url of 16 bytes is ~22 chars
      expect(hash.length).toBeGreaterThan(0);
      expect(hash.length).toBeLessThanOrEqual(22);
    });

    it('should produce deterministic output', () => {
      const hash1 = computeAtHash('deterministic-test');
      const hash2 = computeAtHash('deterministic-test');
      expect(hash1).toBe(hash2);
    });

    it('should produce different hashes for different tokens', () => {
      const hash1 = computeAtHash('token-a');
      const hash2 = computeAtHash('token-b');
      expect(hash1).not.toBe(hash2);
    });
  });

  describe('createIdToken', () => {
    it('should create a valid ID token with at_hash and all claims', async () => {
      const { keyPair } = await setupKeys();
      const accessToken = await createTestAccessToken(keyPair);

      const result = await createIdToken(
        TEST_CLAIMS,
        keyPair,
        TEST_ISSUER,
        TEST_AUDIENCE,
        accessToken,
      );

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      const header = decodeProtectedHeader(result.value);
      expect(header.alg).toBe('ES256');
      expect(header.kid).toBe('id-test-key');
      expect(header.typ).toBe('JWT');

      const payload = decodeJwt(result.value);
      expect(payload.sub).toBe('user-123');
      expect(payload['email']).toBe('user@example.com');
      expect(payload['name']).toBe('Test User');
      expect(payload['tenant_id']).toBe('tenant-456');
      expect(payload['nonce']).toBe('nonce-abc');
      expect(payload['at_hash']).toBe(computeAtHash(accessToken));
      expect(payload.iss).toBe(TEST_ISSUER);
      expect(payload.aud).toBe(TEST_AUDIENCE);
    });

    it('should omit optional claims when not provided', async () => {
      const { keyPair } = await setupKeys();
      const accessToken = await createTestAccessToken(keyPair);

      const minimalClaims: IdTokenClaims = {
        sub: 'user-minimal',
        tenant_id: 'tenant-789',
      };

      const result = await createIdToken(
        minimalClaims,
        keyPair,
        TEST_ISSUER,
        TEST_AUDIENCE,
        accessToken,
      );
      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      const payload = decodeJwt(result.value);
      expect(payload.sub).toBe('user-minimal');
      expect(payload['tenant_id']).toBe('tenant-789');
      expect(payload['email']).toBeUndefined();
      expect(payload['name']).toBeUndefined();
      expect(payload['nonce']).toBeUndefined();
      expect(payload['auth_time']).toBeUndefined();
      // at_hash should always be present
      expect(payload['at_hash']).toBeDefined();
    });

    it('should include auth_time when provided', async () => {
      const { keyPair } = await setupKeys();
      const accessToken = await createTestAccessToken(keyPair);
      const authTime = Math.floor(Date.now() / 1000);

      const claims: IdTokenClaims = {
        sub: 'user-auth-time',
        tenant_id: 'tenant-at',
        auth_time: authTime,
      };

      const result = await createIdToken(claims, keyPair, TEST_ISSUER, TEST_AUDIENCE, accessToken);
      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      const payload = decodeJwt(result.value);
      expect(payload['auth_time']).toBe(authTime);
    });

    it('should return an error when signing fails', async () => {
      const { keyPair } = await setupKeys();
      const accessToken = await createTestAccessToken(keyPair);
      vi.spyOn(SignJWT.prototype, 'sign').mockRejectedValue(new Error('id sign failed'));

      const result = await createIdToken(
        TEST_CLAIMS,
        keyPair,
        TEST_ISSUER,
        TEST_AUDIENCE,
        accessToken,
      );

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('ID_TOKEN_CREATE_FAILED');
    });

    it('should stringify non-error signing failures', async () => {
      const { keyPair } = await setupKeys();
      const accessToken = await createTestAccessToken(keyPair);
      vi.spyOn(SignJWT.prototype, 'sign').mockRejectedValue('id-sign-non-error');

      const result = await createIdToken(
        TEST_CLAIMS,
        keyPair,
        TEST_ISSUER,
        TEST_AUDIENCE,
        accessToken,
      );

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('ID_TOKEN_CREATE_FAILED');
      expect(result.error.context?.['cause']).toBe('id-sign-non-error');
    });
  });

  describe('verifyIdToken', () => {
    it('should verify a valid ID token and return correct claims', async () => {
      const { keyPair, jwks } = await setupKeys();
      const accessToken = await createTestAccessToken(keyPair);

      const createResult = await createIdToken(
        TEST_CLAIMS,
        keyPair,
        TEST_ISSUER,
        TEST_AUDIENCE,
        accessToken,
      );
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyIdToken(createResult.value, jwks, TEST_ISSUER, TEST_AUDIENCE);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.sub).toBe('user-123');
      expect(result.value.email).toBe('user@example.com');
      expect(result.value.name).toBe('Test User');
      expect(result.value.tenant_id).toBe('tenant-456');
      expect(result.value.nonce).toBe('nonce-abc');
      expect(result.value.at_hash).toBeDefined();
      expect(result.value.iss).toBe(TEST_ISSUER);
      expect(result.value.aud).toBe(TEST_AUDIENCE);
    });

    it('should reject an ID token with wrong audience', async () => {
      const { keyPair, jwks } = await setupKeys();
      const accessToken = await createTestAccessToken(keyPair);

      const createResult = await createIdToken(
        TEST_CLAIMS,
        keyPair,
        TEST_ISSUER,
        TEST_AUDIENCE,
        accessToken,
      );
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyIdToken(createResult.value, jwks, TEST_ISSUER, 'wrong-audience');

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('ID_TOKEN_INVALID');
    });

    it('should reject an ID token with wrong issuer', async () => {
      const { keyPair, jwks } = await setupKeys();
      const accessToken = await createTestAccessToken(keyPair);

      const createResult = await createIdToken(
        TEST_CLAIMS,
        keyPair,
        TEST_ISSUER,
        TEST_AUDIENCE,
        accessToken,
      );
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyIdToken(
        createResult.value,
        jwks,
        'https://wrong.example.com',
        TEST_AUDIENCE,
      );

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('ID_TOKEN_INVALID');
    });

    it('should reject a malformed ID token', async () => {
      const { jwks } = await setupKeys();

      const result = await verifyIdToken('garbage', jwks, TEST_ISSUER, TEST_AUDIENCE);

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('ID_TOKEN_INVALID');
    });

    it('should omit optional claims when verifying minimal token', async () => {
      const { keyPair, jwks } = await setupKeys();
      const accessToken = await createTestAccessToken(keyPair);
      const minimalClaims: IdTokenClaims = {
        sub: 'minimal-user',
        tenant_id: 'tenant-minimal',
      };

      const createResult = await createIdToken(
        minimalClaims,
        keyPair,
        TEST_ISSUER,
        TEST_AUDIENCE,
        accessToken,
      );
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyIdToken(createResult.value, jwks, TEST_ISSUER, TEST_AUDIENCE);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;
      expect(result.value.email).toBeUndefined();
      expect(result.value.name).toBeUndefined();
      expect(result.value.nonce).toBeUndefined();
      expect(result.value.auth_time).toBeUndefined();
    });
  });
});

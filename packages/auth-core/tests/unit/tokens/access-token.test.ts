import { describe, it, expect, vi, afterEach } from 'vitest';
import { decodeJwt, decodeProtectedHeader, SignJWT } from 'jose';
import { isOk, isErr } from '@bastion/auth-types';

import { generateES256KeyPair, buildJWKS } from '../../../src/tokens/signing-keys.js';
import { createAccessToken, verifyAccessToken } from '../../../src/tokens/access-token.js';
import type { AccessTokenClaims } from '../../../src/tokens/access-token.js';

describe('access-token', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const TEST_ISSUER = 'https://auth.example.com';
  const TEST_CLAIMS: AccessTokenClaims = {
    sub: 'user-123',
    tenant_id: 'tenant-456',
    scopes: ['read', 'write'],
  };

  async function setupKeys() {
    const kpResult = await generateES256KeyPair('at-test-key');
    if (!isOk(kpResult)) throw new Error('keygen failed');
    const jwksResult = await buildJWKS([kpResult.value]);
    if (!isOk(jwksResult)) throw new Error('jwks failed');
    return { keyPair: kpResult.value, jwks: jwksResult.value };
  }

  describe('createAccessToken', () => {
    it('should create a valid ES256 JWT with correct claims', async () => {
      const { keyPair } = await setupKeys();

      const result = await createAccessToken(TEST_CLAIMS, keyPair, TEST_ISSUER, 'jti-001');

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      const header = decodeProtectedHeader(result.value);
      expect(header.alg).toBe('ES256');
      expect(header.kid).toBe('at-test-key');
      expect(header.typ).toBe('at+jwt');

      const payload = decodeJwt(result.value);
      expect(payload.sub).toBe('user-123');
      expect(payload['tenant_id']).toBe('tenant-456');
      expect(payload['scopes']).toEqual(['read', 'write']);
      expect(payload.iss).toBe(TEST_ISSUER);
      expect(payload.aud).toBe('bastion-api');
      expect(payload.jti).toBe('jti-001');
      expect(payload.iat).toBeDefined();
      expect(payload.exp).toBeDefined();
    });

    it('should include client_id when provided', async () => {
      const { keyPair } = await setupKeys();
      const claims: AccessTokenClaims = { ...TEST_CLAIMS, client_id: 'client-789' };

      const result = await createAccessToken(claims, keyPair, TEST_ISSUER, 'jti-002');
      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      const payload = decodeJwt(result.value);
      expect(payload['client_id']).toBe('client-789');
    });

    it('should not include client_id when not provided', async () => {
      const { keyPair } = await setupKeys();

      const result = await createAccessToken(TEST_CLAIMS, keyPair, TEST_ISSUER, 'jti-003');
      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      const payload = decodeJwt(result.value);
      expect(payload['client_id']).toBeUndefined();
    });

    it('should set expiration to 15 minutes from now', async () => {
      const { keyPair } = await setupKeys();

      const result = await createAccessToken(TEST_CLAIMS, keyPair, TEST_ISSUER, 'jti-exp');
      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      const payload = decodeJwt(result.value);
      const now = Math.floor(Date.now() / 1000);
      const diff = (payload.exp as number) - now;

      // Should be approximately 15 minutes (900s), allow 5s tolerance
      expect(diff).toBeGreaterThanOrEqual(895);
      expect(diff).toBeLessThanOrEqual(905);
    });

    it('should return an error when signing fails', async () => {
      const { keyPair } = await setupKeys();
      vi.spyOn(SignJWT.prototype, 'sign').mockRejectedValue(new Error('sign failure'));

      const result = await createAccessToken(TEST_CLAIMS, keyPair, TEST_ISSUER, 'jti-fail');

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('TOKEN_CREATE_FAILED');
    });

    it('should stringify non-error signing failures', async () => {
      const { keyPair } = await setupKeys();
      vi.spyOn(SignJWT.prototype, 'sign').mockRejectedValue('sign-non-error');

      const result = await createAccessToken(TEST_CLAIMS, keyPair, TEST_ISSUER, 'jti-fail-string');

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('TOKEN_CREATE_FAILED');
      expect(result.error.context?.['cause']).toBe('sign-non-error');
    });
  });

  describe('verifyAccessToken', () => {
    it('should verify a valid token and return correct claims', async () => {
      const { keyPair, jwks } = await setupKeys();

      const createResult = await createAccessToken(TEST_CLAIMS, keyPair, TEST_ISSUER, 'jti-v1');
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyAccessToken(createResult.value, jwks, TEST_ISSUER);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.sub).toBe('user-123');
      expect(result.value.tenant_id).toBe('tenant-456');
      expect(result.value.scopes).toEqual(['read', 'write']);
      expect(result.value.iss).toBe(TEST_ISSUER);
      expect(result.value.aud).toBe('bastion-api');
      expect(result.value.jti).toBe('jti-v1');
    });

    it('should reject a token with wrong issuer', async () => {
      const { keyPair, jwks } = await setupKeys();

      const createResult = await createAccessToken(TEST_CLAIMS, keyPair, TEST_ISSUER, 'jti-iss');
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyAccessToken(createResult.value, jwks, 'https://wrong-issuer.com');

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('TOKEN_INVALID');
    });

    it('should reject a token signed with a different key', async () => {
      const keys1 = await setupKeys();
      const keys2 = await setupKeys();

      const createResult = await createAccessToken(
        TEST_CLAIMS,
        keys1.keyPair,
        TEST_ISSUER,
        'jti-key',
      );
      if (!isOk(createResult)) throw new Error('create failed');

      // Verify with different key set
      const result = await verifyAccessToken(createResult.value, keys2.jwks, TEST_ISSUER);

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('TOKEN_INVALID');
    });

    it('should reject a malformed token', async () => {
      const { jwks } = await setupKeys();

      const result = await verifyAccessToken('not.a.jwt', jwks, TEST_ISSUER);

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('TOKEN_INVALID');
    });

    it('should include client_id in verified payload when present in token', async () => {
      const { keyPair, jwks } = await setupKeys();
      const claims: AccessTokenClaims = {
        sub: 'user-123',
        tenant_id: 'tenant-456',
        scopes: ['read'],
        client_id: 'client-abc',
      };

      const createResult = await createAccessToken(claims, keyPair, TEST_ISSUER, 'jti-client');
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyAccessToken(createResult.value, jwks, TEST_ISSUER);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;
      expect(result.value.client_id).toBe('client-abc');
    });
  });
});

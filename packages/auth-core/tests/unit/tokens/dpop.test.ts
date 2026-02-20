import { describe, it, expect } from 'vitest';
import * as jose from 'jose';
import { isOk, isErr } from '@bastion/auth-types';

import { createDPoPProof, verifyDPoPProof } from '../../../src/tokens/dpop.js';

describe('dpop', () => {
  async function setupClientKeys() {
    return jose.generateKeyPair('ES256');
  }

  describe('createDPoPProof', () => {
    it('should create a valid DPoP proof JWT', async () => {
      const { privateKey, publicKey } = await setupClientKeys();

      const result = await createDPoPProof(
        { method: 'POST', url: 'https://auth.example.com/token' },
        privateKey,
        publicKey,
        'dpop-jti-1',
      );

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      // Should be a valid JWT string (3 base64url parts)
      expect(result.value.split('.').length).toBe(3);
    });

    it('should include ath claim when accessTokenHash is provided', async () => {
      const { privateKey, publicKey } = await setupClientKeys();

      const result = await createDPoPProof(
        {
          method: 'GET',
          url: 'https://api.example.com/resource',
          accessTokenHash: 'fUHyO2r2Z3DZ53EsNrWBb0xWXoaNy59IiKCAqksmQEo',
        },
        privateKey,
        publicKey,
        'dpop-jti-2',
      );

      expect(isOk(result)).toBe(true);
    });

    it('should include nonce when provided', async () => {
      const { privateKey, publicKey } = await setupClientKeys();

      const result = await createDPoPProof(
        { method: 'POST', url: 'https://auth.example.com/token', nonce: 'server-nonce-123' },
        privateKey,
        publicKey,
        'dpop-jti-3',
      );

      expect(isOk(result)).toBe(true);
    });

    it('should return an error when given an invalid public key', async () => {
      const { privateKey } = await setupClientKeys();

      const result = await createDPoPProof(
        { method: 'POST', url: 'https://auth.example.com/token' },
        privateKey,
        // SAFETY: Invalid key object is intentional to exercise error handling.
        {} as Parameters<typeof createDPoPProof>[2],
        'dpop-invalid-public-key',
      );

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('DPOP_CREATE_FAILED');
    });
  });

  describe('verifyDPoPProof', () => {
    it('should verify a valid DPoP proof and return correct claims', async () => {
      const { privateKey, publicKey } = await setupClientKeys();
      const method = 'POST';
      const url = 'https://auth.example.com/token';

      const createResult = await createDPoPProof(
        { method, url },
        privateKey,
        publicKey,
        'dpop-verify-1',
      );
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyDPoPProof(createResult.value, method, url);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.htm).toBe(method);
      expect(result.value.htu).toBe(url);
      expect(result.value.jti).toBe('dpop-verify-1');
      expect(result.value.iat).toBeDefined();
      expect(result.value.thumbprint).toBeDefined();
      expect(result.value.thumbprint.length).toBeGreaterThan(0);
    });

    it('should reject a proof with mismatched HTTP method', async () => {
      const { privateKey, publicKey } = await setupClientKeys();

      const createResult = await createDPoPProof(
        { method: 'POST', url: 'https://auth.example.com/token' },
        privateKey,
        publicKey,
        'dpop-method-mismatch',
      );
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyDPoPProof(
        createResult.value,
        'GET',
        'https://auth.example.com/token',
      );

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('DPOP_HTM_MISMATCH');
    });

    it('should reject a proof with mismatched URL', async () => {
      const { privateKey, publicKey } = await setupClientKeys();

      const createResult = await createDPoPProof(
        { method: 'POST', url: 'https://auth.example.com/token' },
        privateKey,
        publicKey,
        'dpop-url-mismatch',
      );
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyDPoPProof(
        createResult.value,
        'POST',
        'https://different.example.com/token',
      );

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('DPOP_HTU_MISMATCH');
    });

    it('should reject a proof with wrong access token hash', async () => {
      const { privateKey, publicKey } = await setupClientKeys();

      const createResult = await createDPoPProof(
        { method: 'GET', url: 'https://api.example.com/resource', accessTokenHash: 'correct-hash' },
        privateKey,
        publicKey,
        'dpop-ath-mismatch',
      );
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyDPoPProof(
        createResult.value,
        'GET',
        'https://api.example.com/resource',
        'wrong-hash',
      );

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('DPOP_ATH_MISMATCH');
    });

    it('should reject a proof with wrong nonce', async () => {
      const { privateKey, publicKey } = await setupClientKeys();

      const createResult = await createDPoPProof(
        { method: 'POST', url: 'https://auth.example.com/token', nonce: 'correct-nonce' },
        privateKey,
        publicKey,
        'dpop-nonce-mismatch',
      );
      if (!isOk(createResult)) throw new Error('create failed');

      const result = await verifyDPoPProof(
        createResult.value,
        'POST',
        'https://auth.example.com/token',
        undefined,
        'wrong-nonce',
      );

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('DPOP_NONCE_MISMATCH');
    });

    it('should return consistent thumbprint for the same key', async () => {
      const { privateKey, publicKey } = await setupClientKeys();

      const proof1 = await createDPoPProof(
        { method: 'POST', url: 'https://auth.example.com/token' },
        privateKey,
        publicKey,
        'dpop-thumb-1',
      );
      const proof2 = await createDPoPProof(
        { method: 'GET', url: 'https://api.example.com/resource' },
        privateKey,
        publicKey,
        'dpop-thumb-2',
      );
      if (!isOk(proof1) || !isOk(proof2)) throw new Error('create failed');

      const verify1 = await verifyDPoPProof(proof1.value, 'POST', 'https://auth.example.com/token');
      const verify2 = await verifyDPoPProof(
        proof2.value,
        'GET',
        'https://api.example.com/resource',
      );
      if (!isOk(verify1) || !isOk(verify2)) throw new Error('verify failed');

      expect(verify1.value.thumbprint).toBe(verify2.value.thumbprint);
    });

    it('should reject a malformed proof JWT', async () => {
      const result = await verifyDPoPProof('not.a.jwt', 'POST', 'https://example.com');

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('DPOP_INVALID');
    });

    it('should reject a proof without jti claim', async () => {
      const { privateKey, publicKey } = await setupClientKeys();
      const publicJwk = await jose.exportJWK(publicKey);
      const url = 'https://auth.example.com/token';

      const proof = await new jose.SignJWT({ htm: 'POST', htu: url })
        .setProtectedHeader({ alg: 'ES256', typ: 'dpop+jwt', jwk: publicJwk })
        .setIssuedAt()
        .sign(privateKey);

      const result = await verifyDPoPProof(proof, 'POST', url);

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('DPOP_MISSING_JTI');
    });

    it('should reject a proof without iat claim', async () => {
      const { privateKey, publicKey } = await setupClientKeys();
      const publicJwk = await jose.exportJWK(publicKey);
      const url = 'https://auth.example.com/token';

      const proof = await new jose.SignJWT({ htm: 'POST', htu: url })
        .setProtectedHeader({ alg: 'ES256', typ: 'dpop+jwt', jwk: publicJwk })
        .setJti('dpop-no-iat')
        .sign(privateKey);

      const result = await verifyDPoPProof(proof, 'POST', url);

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('DPOP_MISSING_IAT');
    });
  });
});

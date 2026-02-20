import { describe, it, expect } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';

import { generateES256KeyPair } from '../../../src/tokens/signing-keys.js';
import { createTokenService } from '../../../src/tokens/token-service.js';

describe('token-service', () => {
  const TEST_ISSUER = 'https://auth.example.com';

  async function setupService() {
    const kpResult = await generateES256KeyPair('svc-key');
    if (!isOk(kpResult)) throw new Error('keygen failed');
    return createTokenService({ issuer: TEST_ISSUER, keyPair: kpResult.value });
  }

  describe('createTokenService', () => {
    it('should return a service with all expected methods', async () => {
      const service = await setupService();

      expect(typeof service.createAccessToken).toBe('function');
      expect(typeof service.verifyAccessToken).toBe('function');
      expect(typeof service.createIdToken).toBe('function');
      expect(typeof service.verifyIdToken).toBe('function');
      expect(typeof service.generateRefreshToken).toBe('function');
      expect(typeof service.hashRefreshToken).toBe('function');
      expect(typeof service.createRefreshTokenFamily).toBe('function');
      expect(typeof service.validateRefreshTokenReuse).toBe('function');
      expect(typeof service.createDPoPProof).toBe('function');
      expect(typeof service.verifyDPoPProof).toBe('function');
      expect(typeof service.getJWKS).toBe('function');
    });
  });

  describe('access token round-trip', () => {
    it('should create and verify an access token', async () => {
      const service = await setupService();

      const claims = { sub: 'user-svc-1', tenant_id: 'tenant-svc-1', scopes: ['read'] };
      const createResult = await service.createAccessToken(claims, 'svc-jti-1');
      expect(isOk(createResult)).toBe(true);
      if (!isOk(createResult)) return;

      const verifyResult = await service.verifyAccessToken(createResult.value);
      expect(isOk(verifyResult)).toBe(true);
      if (!isOk(verifyResult)) return;

      expect(verifyResult.value.sub).toBe('user-svc-1');
      expect(verifyResult.value.tenant_id).toBe('tenant-svc-1');
      expect(verifyResult.value.scopes).toEqual(['read']);
    });

    it('should return jwks failure when key export fails during access-token verification', async () => {
      const kpResult = await generateES256KeyPair('svc-bad-jwks-access');
      if (!isOk(kpResult)) throw new Error('keygen failed');

      Object.defineProperty(kpResult.value, 'publicKey', { value: {} });
      const service = createTokenService({ issuer: TEST_ISSUER, keyPair: kpResult.value });

      const result = await service.verifyAccessToken('not-a-token');

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('TOKEN_JWKS_FAILED');
    });
  });

  describe('ID token round-trip', () => {
    it('should create and verify an ID token', async () => {
      const service = await setupService();

      const accessResult = await service.createAccessToken(
        { sub: 'user-id-1', tenant_id: 'tenant-id-1', scopes: ['openid'] },
        'at-for-id',
      );
      if (!isOk(accessResult)) throw new Error('access token failed');

      const idClaims = { sub: 'user-id-1', tenant_id: 'tenant-id-1', email: 'test@test.com' };
      const createResult = await service.createIdToken(idClaims, 'client-1', accessResult.value);
      expect(isOk(createResult)).toBe(true);
      if (!isOk(createResult)) return;

      const verifyResult = await service.verifyIdToken(createResult.value, 'client-1');
      expect(isOk(verifyResult)).toBe(true);
      if (!isOk(verifyResult)) return;

      expect(verifyResult.value.sub).toBe('user-id-1');
      expect(verifyResult.value.email).toBe('test@test.com');
    });

    it('should return jwks failure when key export fails during id-token verification', async () => {
      const kpResult = await generateES256KeyPair('svc-bad-jwks-id');
      if (!isOk(kpResult)) throw new Error('keygen failed');

      Object.defineProperty(kpResult.value, 'publicKey', { value: {} });
      const service = createTokenService({ issuer: TEST_ISSUER, keyPair: kpResult.value });

      const result = await service.verifyIdToken('not-a-token', 'client-1');

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('TOKEN_JWKS_FAILED');
    });
  });

  describe('refresh token operations', () => {
    it('should generate and hash refresh tokens', async () => {
      const service = await setupService();

      const result = service.generateRefreshToken();
      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      const hash = service.hashRefreshToken(result.value.token);
      expect(hash).toBe(result.value.hash);
    });

    it('should create and validate refresh token families', async () => {
      const service = await setupService();

      const tokenResult = service.generateRefreshToken();
      if (!isOk(tokenResult)) throw new Error('generate failed');

      const familyResult = service.createRefreshTokenFamily('fam-svc-1', tokenResult.value.hash);
      expect(isOk(familyResult)).toBe(true);
      if (!isOk(familyResult)) return;

      // Valid reuse
      const validResult = service.validateRefreshTokenReuse(
        tokenResult.value.hash,
        familyResult.value,
      );
      expect(isOk(validResult)).toBe(true);
      if (!isOk(validResult)) return;
      expect(validResult.value.isValid).toBe(true);

      // Token reuse (compromised)
      const reuseResult = service.validateRefreshTokenReuse('old-hash', familyResult.value);
      expect(isOk(reuseResult)).toBe(true);
      if (!isOk(reuseResult)) return;
      expect(reuseResult.value.familyCompromised).toBe(true);
    });
  });

  describe('DPoP operations', () => {
    it('should create and verify DPoP proofs', async () => {
      const service = await setupService();

      const proofResult = await service.createDPoPProof(
        { method: 'POST', url: 'https://auth.example.com/token' },
        'dpop-svc-1',
      );
      expect(isOk(proofResult)).toBe(true);
      if (!isOk(proofResult)) return;

      const verifyResult = await service.verifyDPoPProof(
        proofResult.value,
        'POST',
        'https://auth.example.com/token',
      );
      expect(isOk(verifyResult)).toBe(true);
      if (!isOk(verifyResult)) return;

      expect(verifyResult.value.htm).toBe('POST');
      expect(verifyResult.value.htu).toBe('https://auth.example.com/token');
    });
  });

  describe('getJWKS', () => {
    it('should return a valid JWKS', async () => {
      const service = await setupService();

      const result = await service.getJWKS();
      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.keys).toHaveLength(1);
      expect(result.value.keys[0]?.kid).toBe('svc-key');
      expect(result.value.keys[0]?.alg).toBe('ES256');
    });
  });
});

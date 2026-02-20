import { describe, it, expect } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';

import {
  generateES256KeyPair,
  exportPublicJWK,
  buildJWKS,
  serializeKeyPair,
  deserializeKeyPair,
} from '../../../src/tokens/signing-keys.js';

describe('signing-keys', () => {
  describe('generateES256KeyPair', () => {
    it('should generate a valid ES256 key pair with the given kid', async () => {
      const result = await generateES256KeyPair('test-key-1');

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.kid).toBe('test-key-1');
      expect(result.value.privateKey).toBeDefined();
      expect(result.value.publicKey).toBeDefined();
    });

    it('should generate unique key pairs on each call', async () => {
      const result1 = await generateES256KeyPair('key-a');
      const result2 = await generateES256KeyPair('key-b');

      expect(isOk(result1)).toBe(true);
      expect(isOk(result2)).toBe(true);
      if (!isOk(result1) || !isOk(result2)) return;

      // Different key pairs should produce different JWKs
      const jwk1 = await exportPublicJWK(result1.value);
      const jwk2 = await exportPublicJWK(result2.value);
      if (!isOk(jwk1) || !isOk(jwk2)) return;

      expect(jwk1.value.x).not.toBe(jwk2.value.x);
    });

    it('should return an error when WebCrypto is unavailable', async () => {
      const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
      Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });

      try {
        const result = await generateES256KeyPair('missing-crypto');

        expect(isErr(result)).toBe(true);
        if (!isErr(result)) return;
        expect(result.error.code).toBe('CRYPTO_KEYGEN_FAILED');
      } finally {
        if (cryptoDescriptor !== undefined) {
          Object.defineProperty(globalThis, 'crypto', cryptoDescriptor);
        }
      }
    });

    it('should stringify non-error throwables during key generation', async () => {
      const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
      Object.defineProperty(globalThis, 'crypto', {
        get() {
          throw 'crypto-get-failed';
        },
        configurable: true,
      });

      try {
        const result = await generateES256KeyPair('crypto-getter-fail');

        expect(isErr(result)).toBe(true);
        if (!isErr(result)) return;
        expect(result.error.code).toBe('CRYPTO_KEYGEN_FAILED');
        expect(result.error.context?.['cause']).toBe('crypto-get-failed');
      } finally {
        if (cryptoDescriptor !== undefined) {
          Object.defineProperty(globalThis, 'crypto', cryptoDescriptor);
        }
      }
    });
  });

  describe('exportPublicJWK', () => {
    it('should export a JWK with kid, alg, and use fields set', async () => {
      const kpResult = await generateES256KeyPair('export-test');
      if (!isOk(kpResult)) throw new Error('keygen failed');

      const result = await exportPublicJWK(kpResult.value);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.kid).toBe('export-test');
      expect(result.value.alg).toBe('ES256');
      expect(result.value.use).toBe('sig');
      expect(result.value.kty).toBe('EC');
      expect(result.value.crv).toBe('P-256');
      // Should NOT contain the private key component
      expect(result.value.d).toBeUndefined();
    });

    it('should return an error when given an invalid public key', async () => {
      const result = await exportPublicJWK({
        // SAFETY: Invalid keys are intentionally used to exercise error handling.
        privateKey: {} as Parameters<typeof exportPublicJWK>[0]['privateKey'],
        // SAFETY: Invalid keys are intentionally used to exercise error handling.
        publicKey: {} as Parameters<typeof exportPublicJWK>[0]['publicKey'],
        kid: 'invalid-key',
      });

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('CRYPTO_EXPORT_FAILED');
    });

    it('should stringify non-error throwables during public key export', async () => {
      const result = await exportPublicJWK({
        // SAFETY: Getter throw is intentional to exercise fallback error-string branch.
        get privateKey() {
          return {} as Parameters<typeof exportPublicJWK>[0]['privateKey'];
        },
        // SAFETY: Getter throw is intentional to exercise fallback error-string branch.
        get publicKey() {
          throw 'export-getter-failed';
        },
        kid: 'invalid-key-getter',
      });

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.context?.['cause']).toBe('export-getter-failed');
    });
  });

  describe('buildJWKS', () => {
    it('should build a JWKS with all provided key pairs', async () => {
      const kp1 = await generateES256KeyPair('jwks-1');
      const kp2 = await generateES256KeyPair('jwks-2');
      if (!isOk(kp1) || !isOk(kp2)) throw new Error('keygen failed');

      const result = await buildJWKS([kp1.value, kp2.value]);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.keys).toHaveLength(2);
      expect(result.value.keys[0]?.kid).toBe('jwks-1');
      expect(result.value.keys[1]?.kid).toBe('jwks-2');
    });

    it('should build an empty JWKS when given no key pairs', async () => {
      const result = await buildJWKS([]);

      expect(isOk(result)).toBe(true);
      if (!isOk(result)) return;

      expect(result.value.keys).toHaveLength(0);
    });

    it('should return an error when any key export fails', async () => {
      const invalidKeyPair = {
        // SAFETY: Invalid keys are intentionally used to exercise error handling.
        privateKey: {} as Parameters<typeof exportPublicJWK>[0]['privateKey'],
        // SAFETY: Invalid keys are intentionally used to exercise error handling.
        publicKey: {} as Parameters<typeof exportPublicJWK>[0]['publicKey'],
        kid: 'invalid',
      };

      const result = await buildJWKS([invalidKeyPair]);

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('CRYPTO_EXPORT_FAILED');
    });

    it('should return a jwks build error when iteration fails unexpectedly', async () => {
      const badKeyPairs = {
        [Symbol.iterator]() {
          throw 'iterator-failed';
        },
      };

      // SAFETY: Non-array iterable is intentional to exercise outer buildJWKS catch branch.
      const result = await buildJWKS(badKeyPairs as never);

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('CRYPTO_JWKS_BUILD_FAILED');
      expect(result.error.message).toContain('Failed to build JWKS');
    });

    it('should capture Error instances from jwks iteration failures', async () => {
      const badKeyPairs = {
        [Symbol.iterator]() {
          throw new Error('iterator-error');
        },
      };

      // SAFETY: Non-array iterable is intentional to exercise outer buildJWKS catch branch.
      const result = await buildJWKS(badKeyPairs as never);

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('CRYPTO_JWKS_BUILD_FAILED');
      expect(result.error.context?.['cause']).toBe('iterator-error');
    });
  });

  describe('serializeKeyPair / deserializeKeyPair', () => {
    it('should round-trip a key pair through serialization and deserialization', async () => {
      const kpResult = await generateES256KeyPair('roundtrip-key');
      if (!isOk(kpResult)) throw new Error('keygen failed');

      const serialized = await serializeKeyPair(kpResult.value);
      expect(isOk(serialized)).toBe(true);
      if (!isOk(serialized)) return;

      expect(serialized.value.kid).toBe('roundtrip-key');
      expect(serialized.value.privateJwk.kid).toBe('roundtrip-key');
      expect(serialized.value.privateJwk.alg).toBe('ES256');
      expect(serialized.value.publicJwk.kid).toBe('roundtrip-key');
      expect(serialized.value.publicJwk.alg).toBe('ES256');
      expect(serialized.value.publicJwk.use).toBe('sig');

      // Private key JWK should contain the 'd' parameter
      expect(serialized.value.privateJwk.d).toBeDefined();
      // Public key JWK should NOT contain 'd'
      expect(serialized.value.publicJwk.d).toBeUndefined();

      const deserialized = await deserializeKeyPair(serialized.value);
      expect(isOk(deserialized)).toBe(true);
      if (!isOk(deserialized)) return;

      expect(deserialized.value.kid).toBe('roundtrip-key');

      // Verify the deserialized keys work by exporting and comparing
      const originalJwk = await exportPublicJWK(kpResult.value);
      const deserializedJwk = await exportPublicJWK(deserialized.value);
      if (!isOk(originalJwk) || !isOk(deserializedJwk)) return;

      expect(deserializedJwk.value.x).toBe(originalJwk.value.x);
      expect(deserializedJwk.value.y).toBe(originalJwk.value.y);
    });

    it('should return an error when deserializing invalid JWK data', async () => {
      const invalid = {
        privateJwk: { kty: 'EC', crv: 'P-256', x: 'invalid', d: 'invalid' },
        publicJwk: { kty: 'EC', crv: 'P-256', x: 'invalid' },
        kid: 'bad-key',
      };

      const result = await deserializeKeyPair(invalid);
      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;

      expect(result.error.code).toBe('CRYPTO_DESERIALIZE_FAILED');
    });

    it('should return an error when serializing invalid key material', async () => {
      const result = await serializeKeyPair({
        // SAFETY: Invalid keys are intentionally used to exercise error handling.
        privateKey: {} as Parameters<typeof serializeKeyPair>[0]['privateKey'],
        // SAFETY: Invalid keys are intentionally used to exercise error handling.
        publicKey: {} as Parameters<typeof serializeKeyPair>[0]['publicKey'],
        kid: 'serialize-invalid',
      });

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.code).toBe('CRYPTO_SERIALIZE_FAILED');
    });

    it('should stringify non-error throwables during serialization', async () => {
      const result = await serializeKeyPair({
        // SAFETY: Getter throw is intentional to exercise fallback error-string branch.
        get privateKey() {
          throw 'serialize-getter-failed';
        },
        // SAFETY: Getter throw is intentional to satisfy object shape.
        get publicKey() {
          return {} as Parameters<typeof serializeKeyPair>[0]['publicKey'];
        },
        kid: 'serialize-getter',
      });

      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.context?.['cause']).toBe('serialize-getter-failed');
    });

    it('should stringify non-error throwables during deserialization', async () => {
      const invalidSerialized = {
        get privateJwk() {
          throw 'deserialize-getter-failed';
        },
        publicJwk: {},
        kid: 'deserialize-getter',
      };

      // SAFETY: Getter throw is intentional to exercise fallback error-string branch.
      const result = await deserializeKeyPair(invalidSerialized as never);
      expect(isErr(result)).toBe(true);
      if (!isErr(result)) return;
      expect(result.error.context?.['cause']).toBe('deserialize-getter-failed');
    });
  });
});

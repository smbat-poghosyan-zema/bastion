import { randomBytes } from 'node:crypto';

import { describe, it, expect, beforeEach } from 'vitest';
import * as jose from 'jose';
import { isOk, isErr } from '@bastion/auth-types';

import { createKeyManager } from '../../../src/crypto/key-manager.js';
import type { KeyManager, KeyManagerConfig } from '../../../src/crypto/key-manager.js';

/** Generates a valid 32-byte hex master key for testing. */
function testMasterKey(): string {
  return randomBytes(32).toString('hex');
}

function testConfig(overrides?: Partial<KeyManagerConfig>): KeyManagerConfig {
  return {
    masterKey: testMasterKey(),
    algorithm: 'ES256',
    keyLifetimeMs: null,
    ...overrides,
  };
}

describe('createKeyManager', () => {
  it('should create a key manager without error', () => {
    const km = createKeyManager(testConfig());
    expect(km).toBeDefined();
  });

  it('should throw if master key is too short', () => {
    expect(() => createKeyManager(testConfig({ masterKey: 'aabbcc' }))).toThrow(
      'Master key must be exactly 32 bytes',
    );
  });

  it('should throw if master key is too long', () => {
    const longKey = randomBytes(64).toString('hex');
    expect(() => createKeyManager(testConfig({ masterKey: longKey }))).toThrow(
      'Master key must be exactly 32 bytes',
    );
  });
});

describe('KeyManager.generateKeyPair', () => {
  let km: KeyManager;

  beforeEach(() => {
    km = createKeyManager(testConfig());
  });

  it('should generate a key pair and return Ok with a StoredKey', async () => {
    const result = await km.generateKeyPair();
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const key = result.value;
      expect(key.kid).toHaveLength(32);
      expect(key.algorithm).toBe('ES256');
      expect(key.isActive).toBe(true);
      expect(key.encryptedPrivateKey).toBeTruthy();
      expect(key.iv).toBeTruthy();
      expect(key.authTag).toBeTruthy();
      expect(key.publicKey).toBeDefined();
      expect(key.publicKey['kty']).toBe('EC');
      expect(key.publicKey['crv']).toBe('P-256');
      expect(key.publicKey['kid']).toBe(key.kid);
      expect(key.publicKey['alg']).toBe('ES256');
      expect(key.publicKey['use']).toBe('sig');
      expect(key.createdAt).toBeTruthy();
      expect(key.expiresAt).toBeNull();
    }
  });

  it('should set expiresAt when keyLifetimeMs is configured', async () => {
    const km2 = createKeyManager(testConfig({ keyLifetimeMs: 3600_000 }));
    const result = await km2.generateKeyPair();
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.expiresAt).not.toBeNull();
      const created = new Date(result.value.createdAt).getTime();
      const expires = new Date(result.value.expiresAt!).getTime();
      expect(expires - created).toBe(3600_000);
    }
  });

  it('should mark previous active key as inactive when generating new key', async () => {
    const r1 = await km.generateKeyPair();
    expect(isOk(r1)).toBe(true);

    const r2 = await km.generateKeyPair();
    expect(isOk(r2)).toBe(true);

    const allKeys = km.getAllKeys();
    expect(allKeys).toHaveLength(2);

    const activeKeys = allKeys.filter((k) => k.isActive);
    expect(activeKeys).toHaveLength(1);
    if (isOk(r2)) {
      expect(activeKeys[0]?.kid).toBe(r2.value.kid);
    }
  });

  it('should return an error when WebCrypto is unavailable', async () => {
    const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });

    try {
      const result = await km.generateKeyPair();

      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.code).toBe('KEY_GENERATION_FAILED');
      }
    } finally {
      if (cryptoDescriptor !== undefined) {
        Object.defineProperty(globalThis, 'crypto', cryptoDescriptor);
      }
    }
  });
});

describe('KeyManager.getActiveKey', () => {
  let km: KeyManager;

  beforeEach(() => {
    km = createKeyManager(testConfig());
  });

  it('should return Err when no keys have been generated', () => {
    const result = km.getActiveKey();
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('NO_ACTIVE_KEY');
    }
  });

  it('should return the active key after generation', async () => {
    const genResult = await km.generateKeyPair();
    expect(isOk(genResult)).toBe(true);

    const result = km.getActiveKey();
    expect(isOk(result)).toBe(true);
    if (isOk(result) && isOk(genResult)) {
      expect(result.value.kid).toBe(genResult.value.kid);
    }
  });
});

describe('KeyManager.getKey', () => {
  let km: KeyManager;

  beforeEach(() => {
    km = createKeyManager(testConfig());
  });

  it('should return Err for non-existent kid', () => {
    const result = km.getKey('non-existent');
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('KEY_NOT_FOUND');
    }
  });

  it('should return the correct key by kid', async () => {
    const genResult = await km.generateKeyPair();
    expect(isOk(genResult)).toBe(true);
    if (isOk(genResult)) {
      const result = km.getKey(genResult.value.kid);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value.kid).toBe(genResult.value.kid);
      }
    }
  });
});

describe('KeyManager.getPrivateKey / getPublicKey', () => {
  let km: KeyManager;
  let kid: string;

  beforeEach(async () => {
    km = createKeyManager(testConfig());
    const result = await km.generateKeyPair();
    if (isOk(result)) {
      kid = result.value.kid;
    }
  });

  it('should decrypt and return a usable private key', async () => {
    const result = await km.getPrivateKey(kid);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      // Verify the key can actually sign something
      const jwt = await new jose.SignJWT({ sub: 'test' })
        .setProtectedHeader({ alg: 'ES256', kid })
        .setIssuedAt()
        .sign(result.value);
      expect(jwt).toBeTruthy();
      expect(jwt.split('.')).toHaveLength(3);
    }
  });

  it('should return a usable public key for verification', async () => {
    const privResult = await km.getPrivateKey(kid);
    const pubResult = await km.getPublicKey(kid);
    expect(isOk(privResult)).toBe(true);
    expect(isOk(pubResult)).toBe(true);

    if (isOk(privResult) && isOk(pubResult)) {
      const jwt = await new jose.SignJWT({ sub: 'test-user' })
        .setProtectedHeader({ alg: 'ES256', kid })
        .setIssuedAt()
        .sign(privResult.value);

      const { payload } = await jose.jwtVerify(jwt, pubResult.value);
      expect(payload['sub']).toBe('test-user');
    }
  });

  it('should return Err for non-existent kid on getPrivateKey', async () => {
    const result = await km.getPrivateKey('non-existent');
    expect(isErr(result)).toBe(true);
  });

  it('should return Err for non-existent kid on getPublicKey', async () => {
    const result = await km.getPublicKey('non-existent');
    expect(isErr(result)).toBe(true);
  });

  it('should return Err when private key decryption fails', async () => {
    const storedKey = km.getAllKeys()[0];
    if (storedKey === undefined) return;

    Object.defineProperty(storedKey, 'authTag', { value: 'invalid-auth-tag' });
    const result = await km.getPrivateKey(kid);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('KEY_DECRYPTION_FAILED');
    }
  });

  it('should return Err when public key import fails', async () => {
    const storedKey = km.getAllKeys()[0];
    if (storedKey === undefined) return;

    Object.defineProperty(storedKey, 'publicKey', { value: { kty: 'EC' } });
    const result = await km.getPublicKey(kid);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('KEY_IMPORT_FAILED');
    }
  });

  it('should stringify non-error throwables during private key decryption', async () => {
    const storedKey = km.getAllKeys()[0];
    if (storedKey === undefined) return;

    Object.defineProperty(storedKey, 'encryptedPrivateKey', {
      get() {
        throw 'decrypt-non-error';
      },
    });
    const result = await km.getPrivateKey(kid);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('KEY_DECRYPTION_FAILED');
      expect(result.error.context?.['cause']).toBe('decrypt-non-error');
    }
  });

  it('should stringify non-error throwables during public key import', async () => {
    const storedKey = km.getAllKeys()[0];
    if (storedKey === undefined) return;

    Object.defineProperty(storedKey, 'publicKey', {
      get() {
        throw 'import-non-error';
      },
    });
    const result = await km.getPublicKey(kid);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('KEY_IMPORT_FAILED');
      expect(result.error.context?.['cause']).toBe('import-non-error');
    }
  });
});

describe('KeyManager.rotateKeys', () => {
  it('should generate a new active key and deactivate the previous one', async () => {
    const km = createKeyManager(testConfig());

    const r1 = await km.generateKeyPair();
    expect(isOk(r1)).toBe(true);

    const r2 = await km.rotateKeys();
    expect(isOk(r2)).toBe(true);

    const allKeys = km.getAllKeys();
    expect(allKeys).toHaveLength(2);

    const activeKeys = allKeys.filter((k) => k.isActive);
    expect(activeKeys).toHaveLength(1);

    if (isOk(r1) && isOk(r2)) {
      expect(activeKeys[0]?.kid).toBe(r2.value.kid);
      expect(r2.value.kid).not.toBe(r1.value.kid);
    }
  });

  it('should still allow verification with old key after rotation', async () => {
    const km = createKeyManager(testConfig());

    const r1 = await km.generateKeyPair();
    expect(isOk(r1)).toBe(true);

    let oldKid = '';
    if (isOk(r1)) {
      oldKid = r1.value.kid;
    }

    // Sign with old key
    const oldPriv = await km.getPrivateKey(oldKid);
    expect(isOk(oldPriv)).toBe(true);

    let jwt = '';
    if (isOk(oldPriv)) {
      jwt = await new jose.SignJWT({ sub: 'rotate-test' })
        .setProtectedHeader({ alg: 'ES256', kid: oldKid })
        .setIssuedAt()
        .sign(oldPriv.value);
    }

    // Rotate
    await km.rotateKeys();

    // Verify with old public key
    const oldPub = await km.getPublicKey(oldKid);
    expect(isOk(oldPub)).toBe(true);
    if (isOk(oldPub)) {
      const { payload } = await jose.jwtVerify(jwt, oldPub.value);
      expect(payload['sub']).toBe('rotate-test');
    }
  });
});

describe('KeyManager.getJwks', () => {
  it('should return empty array when no keys exist', () => {
    const km = createKeyManager(testConfig());
    expect(km.getJwks()).toEqual([]);
  });

  it('should return public JWKs for all non-expired keys', async () => {
    const km = createKeyManager(testConfig());
    await km.generateKeyPair();
    await km.generateKeyPair();

    const jwks = km.getJwks();
    expect(jwks).toHaveLength(2);
    for (const jwk of jwks) {
      expect(jwk['kty']).toBe('EC');
      expect(jwk['crv']).toBe('P-256');
      expect(jwk['alg']).toBe('ES256');
      expect(jwk['kid']).toBeTruthy();
      // SECURITY: Private key components must not be in JWKS
      expect(jwk['d']).toBeUndefined();
    }
  });

  it('should exclude expired keys from JWKS', async () => {
    // Use a very short lifetime so we can test expiration
    const km = createKeyManager(testConfig({ keyLifetimeMs: 1 }));
    await km.generateKeyPair();

    // Wait just enough for the key to expire
    await new Promise((resolve) => setTimeout(resolve, 10));

    const jwks = km.getJwks();
    expect(jwks).toHaveLength(0);
  });
});

describe('KeyManager.getAllKeys', () => {
  it('should return empty array when no keys exist', () => {
    const km = createKeyManager(testConfig());
    expect(km.getAllKeys()).toEqual([]);
  });

  it('should return a copy of the keys array', async () => {
    const km = createKeyManager(testConfig());
    await km.generateKeyPair();

    const keys1 = km.getAllKeys();
    const keys2 = km.getAllKeys();
    expect(keys1).not.toBe(keys2);
    expect(keys1).toEqual(keys2);
  });
});

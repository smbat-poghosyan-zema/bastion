import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { ok, err, InternalError } from '@bastion/auth-types';
import * as jose from 'jose';

import type { Result } from '@bastion/auth-types';

/** Supported signing algorithms. */
export type SigningAlgorithm = 'ES256';

/** A stored key entry with metadata. */
export interface StoredKey {
  /** Unique key identifier (kid). */
  readonly kid: string;
  /** Signing algorithm. */
  readonly algorithm: SigningAlgorithm;
  /** AES-256-GCM encrypted private key (base64). */
  readonly encryptedPrivateKey: string;
  /** AES-256-GCM IV used for encryption (base64). */
  readonly iv: string;
  /** AES-256-GCM auth tag (base64). */
  readonly authTag: string;
  /** JWK-encoded public key. */
  readonly publicKey: jose.JWK;
  /** ISO-8601 creation timestamp. */
  readonly createdAt: string;
  /** ISO-8601 expiration timestamp (null if never expires). */
  readonly expiresAt: string | null;
  /** Whether this key is the current active signing key. */
  readonly isActive: boolean;
}

/** Configuration for the key manager. */
export interface KeyManagerConfig {
  /** AES-256 master encryption key (32 bytes, hex-encoded). */
  readonly masterKey: string;
  /** Default signing algorithm for new keys. */
  readonly algorithm: SigningAlgorithm;
  /** Key lifetime in milliseconds. Null means keys never expire. */
  readonly keyLifetimeMs: number | null;
}

/** Public interface returned by createKeyManager. */
export interface KeyManager {
  /**
   * Generates a new ES256 key pair, encrypts the private key, and stores it.
   *
   * @returns The stored key entry on success, or an InternalError on failure
   */
  generateKeyPair(): Promise<Result<StoredKey, InternalError>>;

  /**
   * Retrieves the current active signing key.
   *
   * @returns The active key, or an InternalError if no active key exists
   */
  getActiveKey(): Result<StoredKey, InternalError>;

  /**
   * Retrieves a key by its kid.
   *
   * @param kid - The key identifier
   * @returns The stored key, or an InternalError if not found
   */
  getKey(kid: string): Result<StoredKey, InternalError>;

  /**
   * Decrypts and returns the private key as a CryptoKey for signing operations.
   *
   * @param kid - The key identifier
   * @returns The imported CryptoKey, or an InternalError on failure
   */
  getPrivateKey(kid: string): Promise<Result<jose.CryptoKey, InternalError>>;

  /**
   * Returns the public key as a CryptoKey for verification operations.
   *
   * @param kid - The key identifier
   * @returns The imported CryptoKey, or an InternalError on failure
   */
  getPublicKey(kid: string): Promise<Result<jose.CryptoKey, InternalError>>;

  /**
   * Rotates keys: generates a new active key and marks the previous one as inactive.
   *
   * @returns The new active key, or an InternalError on failure
   */
  rotateKeys(): Promise<Result<StoredKey, InternalError>>;

  /**
   * Returns the public JWKS (JSON Web Key Set) for all non-expired keys.
   *
   * @returns An array of public JWKs with kid and alg
   */
  getJwks(): jose.JWK[];

  /**
   * Returns all stored keys (for administration/debugging).
   *
   * @returns All stored key entries
   */
  getAllKeys(): ReadonlyArray<StoredKey>;
}

/** AES-256-GCM constants. */
const AES_KEY_BYTES = 32;
const AES_IV_BYTES = 12;
const AES_AUTH_TAG_BYTES = 16;

/**
 * Encrypts data using AES-256-GCM.
 *
 * @param plaintext - The data to encrypt
 * @param masterKeyHex - The hex-encoded 32-byte master key
 * @returns Encrypted data with IV and auth tag
 */
function encryptAesGcm(
  plaintext: Buffer,
  masterKeyHex: string,
): { encrypted: Buffer; iv: Buffer; authTag: Buffer } {
  const key = Buffer.from(masterKeyHex, 'hex');
  const iv = randomBytes(AES_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: AES_AUTH_TAG_BYTES });
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return { encrypted, iv, authTag };
}

/**
 * Decrypts data using AES-256-GCM.
 *
 * @param encrypted - The encrypted data
 * @param iv - The initialization vector
 * @param authTag - The authentication tag
 * @param masterKeyHex - The hex-encoded 32-byte master key
 * @returns Decrypted data
 * @throws Error if decryption or authentication fails
 */
function decryptAesGcm(
  encrypted: Buffer,
  iv: Buffer,
  authTag: Buffer,
  masterKeyHex: string,
): Buffer {
  const key = Buffer.from(masterKeyHex, 'hex');
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: AES_AUTH_TAG_BYTES });
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

/**
 * Creates a key manager that handles ES256 key pair generation, AES-256-GCM encrypted
 * storage, and key rotation.
 *
 * @param config - Key manager configuration
 * @returns A KeyManager instance
 * @throws Error if the master key is invalid
 */
export function createKeyManager(config: KeyManagerConfig): KeyManager {
  const masterKeyBuf = Buffer.from(config.masterKey, 'hex');
  if (masterKeyBuf.length !== AES_KEY_BYTES) {
    throw new Error(
      `Master key must be exactly ${AES_KEY_BYTES} bytes (${AES_KEY_BYTES * 2} hex chars), got ${masterKeyBuf.length} bytes`,
    );
  }

  const keys: StoredKey[] = [];

  async function generateKeyPair(): Promise<Result<StoredKey, InternalError>> {
    try {
      // SECURITY: extractable: true required to export private key for encrypted storage
      const { publicKey, privateKey } = await jose.generateKeyPair(config.algorithm, {
        extractable: true,
      });

      const kid = randomBytes(16).toString('hex');

      // SECURITY: Export private key as PKCS8, then encrypt with AES-256-GCM
      const privatePkcs8 = await jose.exportPKCS8(privateKey);
      const privateKeyBuf = Buffer.from(privatePkcs8, 'utf-8');
      const { encrypted, iv, authTag } = encryptAesGcm(privateKeyBuf, config.masterKey);

      const publicJwk = await jose.exportJWK(publicKey);
      publicJwk['kid'] = kid;
      publicJwk['alg'] = config.algorithm;
      publicJwk['use'] = 'sig';

      const now = new Date();
      const expiresAt =
        config.keyLifetimeMs !== null ? new Date(now.getTime() + config.keyLifetimeMs) : null;

      // Deactivate the current active key
      for (let i = 0; i < keys.length; i++) {
        const existing = keys[i];
        if (existing !== undefined && existing.isActive) {
          keys[i] = { ...existing, isActive: false };
        }
      }

      const storedKey: StoredKey = {
        kid,
        algorithm: config.algorithm,
        encryptedPrivateKey: encrypted.toString('base64'),
        iv: iv.toString('base64'),
        authTag: authTag.toString('base64'),
        publicKey: publicJwk,
        createdAt: now.toISOString(),
        expiresAt: expiresAt !== null ? expiresAt.toISOString() : null,
        isActive: true,
      };

      keys.push(storedKey);
      return ok(storedKey);
    } catch (error) {
      return err(
        new InternalError('Failed to generate key pair', 'KEY_GENERATION_FAILED', {
          algorithm: config.algorithm,
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  function getActiveKey(): Result<StoredKey, InternalError> {
    const active = keys.find((k) => k.isActive);
    if (active === undefined) {
      return err(new InternalError('No active signing key found', 'NO_ACTIVE_KEY'));
    }
    return ok(active);
  }

  function getKey(kid: string): Result<StoredKey, InternalError> {
    const found = keys.find((k) => k.kid === kid);
    if (found === undefined) {
      return err(new InternalError(`Key not found: ${kid}`, 'KEY_NOT_FOUND', { kid }));
    }
    return ok(found);
  }

  async function getPrivateKey(kid: string): Promise<Result<jose.CryptoKey, InternalError>> {
    const keyResult = getKey(kid);
    if (keyResult._tag === 'Err') {
      return keyResult;
    }

    try {
      const storedKey = keyResult.value;
      const encrypted = Buffer.from(storedKey.encryptedPrivateKey, 'base64');
      const iv = Buffer.from(storedKey.iv, 'base64');
      const authTag = Buffer.from(storedKey.authTag, 'base64');

      const decrypted = decryptAesGcm(encrypted, iv, authTag, config.masterKey);
      const pem = decrypted.toString('utf-8');
      const privateKey = await jose.importPKCS8(pem, storedKey.algorithm);
      return ok(privateKey);
    } catch (error) {
      return err(
        new InternalError('Failed to decrypt private key', 'KEY_DECRYPTION_FAILED', {
          kid,
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  async function getPublicKey(kid: string): Promise<Result<jose.CryptoKey, InternalError>> {
    const keyResult = getKey(kid);
    if (keyResult._tag === 'Err') {
      return keyResult;
    }

    try {
      const storedKey = keyResult.value;
      const publicKey = await jose.importJWK(storedKey.publicKey, storedKey.algorithm);
      // SAFETY: importJWK returns CryptoKey for asymmetric algorithms (ES256), Uint8Array only for symmetric
      return ok(publicKey as jose.CryptoKey);
    } catch (error) {
      return err(
        new InternalError('Failed to import public key', 'KEY_IMPORT_FAILED', {
          kid,
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  async function rotateKeys(): Promise<Result<StoredKey, InternalError>> {
    return generateKeyPair();
  }

  function getJwks(): jose.JWK[] {
    const now = Date.now();
    return keys
      .filter((k) => {
        if (k.expiresAt === null) return true;
        return new Date(k.expiresAt).getTime() > now;
      })
      .map((k) => ({ ...k.publicKey }));
  }

  function getAllKeys(): ReadonlyArray<StoredKey> {
    return [...keys];
  }

  return {
    generateKeyPair,
    getActiveKey,
    getKey,
    getPrivateKey,
    getPublicKey,
    rotateKeys,
    getJwks,
    getAllKeys,
  };
}

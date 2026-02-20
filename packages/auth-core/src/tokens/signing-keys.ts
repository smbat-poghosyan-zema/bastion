import { ok, err } from '@bastion/auth-types';
import { InternalError } from '@bastion/auth-types';
import { generateKeyPair, exportJWK, importJWK } from 'jose';

import type { Result } from '@bastion/auth-types';
import type { JWK, CryptoKey as JoseCryptoKey } from 'jose';

/** Represents an ES256 key pair with both private and public keys. */
export interface ES256KeyPair {
  readonly privateKey: JoseCryptoKey;
  readonly publicKey: JoseCryptoKey;
  readonly kid: string;
}

/** Serialized key pair for storage/transport. */
export interface SerializedKeyPair {
  readonly privateJwk: JWK;
  readonly publicJwk: JWK;
  readonly kid: string;
}

/** JWKS response structure conforming to RFC 7517. */
export interface JWKS {
  readonly keys: ReadonlyArray<JWK>;
}

/**
 * Generates a new ES256 (ECDSA P-256) key pair for JWT signing.
 *
 * @param kid - Key ID to assign to the generated pair
 * @returns Result containing the key pair or an InternalError
 */
export async function generateES256KeyPair(
  kid: string,
): Promise<Result<ES256KeyPair, InternalError>> {
  try {
    const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
    return ok({ privateKey, publicKey, kid });
  } catch (cause) {
    return err(
      new InternalError('Failed to generate ES256 key pair', 'CRYPTO_KEYGEN_FAILED', {
        kid,
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

/**
 * Exports the public key from a key pair as a JWK with kid and alg set.
 *
 * @param keyPair - The key pair whose public key to export
 * @returns Result containing the public JWK or an InternalError
 */
export async function exportPublicJWK(keyPair: ES256KeyPair): Promise<Result<JWK, InternalError>> {
  try {
    const jwk = await exportJWK(keyPair.publicKey);
    return ok({ ...jwk, kid: keyPair.kid, alg: 'ES256', use: 'sig' });
  } catch (cause) {
    return err(
      new InternalError('Failed to export public JWK', 'CRYPTO_EXPORT_FAILED', {
        kid: keyPair.kid,
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

/**
 * Builds a JWKS (JSON Web Key Set) from one or more key pairs.
 *
 * @param keyPairs - Array of key pairs to include in the JWKS
 * @returns Result containing the JWKS or an InternalError
 */
export async function buildJWKS(
  keyPairs: ReadonlyArray<ES256KeyPair>,
): Promise<Result<JWKS, InternalError>> {
  try {
    const keys: JWK[] = [];
    for (const kp of keyPairs) {
      const result = await exportPublicJWK(kp);
      if (result._tag === 'Err') {
        return result;
      }
      keys.push(result.value);
    }
    return ok({ keys });
  } catch (cause) {
    return err(
      new InternalError('Failed to build JWKS', 'CRYPTO_JWKS_BUILD_FAILED', {
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

/**
 * Serializes a key pair to JWK format for persistent storage.
 *
 * @param keyPair - The key pair to serialize
 * @returns Result containing the serialized key pair or an InternalError
 */
export async function serializeKeyPair(
  keyPair: ES256KeyPair,
): Promise<Result<SerializedKeyPair, InternalError>> {
  try {
    const privateJwk = await exportJWK(keyPair.privateKey);
    const publicJwk = await exportJWK(keyPair.publicKey);
    return ok({
      privateJwk: { ...privateJwk, kid: keyPair.kid, alg: 'ES256' },
      publicJwk: { ...publicJwk, kid: keyPair.kid, alg: 'ES256', use: 'sig' },
      kid: keyPair.kid,
    });
  } catch (cause) {
    return err(
      new InternalError('Failed to serialize key pair', 'CRYPTO_SERIALIZE_FAILED', {
        kid: keyPair.kid,
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

/**
 * Deserializes a previously serialized key pair back into usable key objects.
 *
 * @param serialized - The serialized key pair to restore
 * @returns Result containing the restored key pair or an InternalError
 */
export async function deserializeKeyPair(
  serialized: SerializedKeyPair,
): Promise<Result<ES256KeyPair, InternalError>> {
  try {
    const privateKey = (await importJWK(serialized.privateJwk, 'ES256')) as JoseCryptoKey;
    const publicKey = (await importJWK(serialized.publicJwk, 'ES256')) as JoseCryptoKey;
    return ok({ privateKey, publicKey, kid: serialized.kid });
  } catch (cause) {
    return err(
      new InternalError('Failed to deserialize key pair', 'CRYPTO_DESERIALIZE_FAILED', {
        kid: serialized.kid,
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

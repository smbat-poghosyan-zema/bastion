import { ok, err } from '@bastion/auth-types';
import { AuthenticationError, InternalError } from '@bastion/auth-types';
import { SignJWT, jwtVerify, calculateJwkThumbprint, EmbeddedJWK, exportJWK } from 'jose';

import type { Result } from '@bastion/auth-types';
import type { JWK, CryptoKey as JoseCryptoKey, JWTPayload } from 'jose';

/** Configuration for creating a DPoP proof. */
export interface DPoPProofConfig {
  readonly method: string;
  readonly url: string;
  readonly accessTokenHash?: string;
  readonly nonce?: string;
}

/** Verified DPoP proof payload. */
export interface VerifiedDPoPProof {
  readonly jti: string;
  readonly htm: string;
  readonly htu: string;
  readonly iat: number;
  readonly ath?: string;
  readonly nonce?: string;
  readonly thumbprint: string;
}

/**
 * Creates a DPoP proof JWT per RFC 9449.
 *
 * @param config - The DPoP proof parameters (method, url, optional ath/nonce)
 * @param privateKey - The client's private key for signing
 * @param publicKey - The client's public key (embedded in the header)
 * @param jti - Unique identifier for the proof
 * @returns Result containing the signed DPoP proof JWT or an InternalError
 */
export async function createDPoPProof(
  config: DPoPProofConfig,
  privateKey: JoseCryptoKey,
  publicKey: JoseCryptoKey,
  jti: string,
): Promise<Result<string, InternalError>> {
  try {
    const publicJwk = await exportJWK(publicKey);

    const builder = new SignJWT({
      htm: config.method,
      htu: config.url,
      ...(config.accessTokenHash !== undefined ? { ath: config.accessTokenHash } : {}),
      ...(config.nonce !== undefined ? { nonce: config.nonce } : {}),
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'dpop+jwt', jwk: publicJwk })
      .setIssuedAt()
      .setJti(jti);

    const proof = await builder.sign(privateKey);
    return ok(proof);
  } catch (cause) {
    return err(
      new InternalError('Failed to create DPoP proof', 'DPOP_CREATE_FAILED', {
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

/**
 * Verifies a DPoP proof JWT per RFC 9449.
 * Validates the signature via the embedded JWK, checks htm/htu, and optionally ath/nonce.
 *
 * @param proof - The DPoP proof JWT string
 * @param expectedMethod - Expected HTTP method (e.g., "POST")
 * @param expectedUrl - Expected HTTP URL
 * @param expectedAccessTokenHash - Expected ath claim (if binding to an access token)
 * @param expectedNonce - Expected nonce (if server-provided nonce is required)
 * @returns Result containing the verified proof or an AuthenticationError
 */
export async function verifyDPoPProof(
  proof: string,
  expectedMethod: string,
  expectedUrl: string,
  expectedAccessTokenHash?: string,
  expectedNonce?: string,
): Promise<Result<VerifiedDPoPProof, AuthenticationError>> {
  try {
    const { payload, protectedHeader } = await jwtVerify(proof, EmbeddedJWK, {
      algorithms: ['ES256'],
      typ: 'dpop+jwt',
    });

    validateDPoPClaims(
      payload,
      expectedMethod,
      expectedUrl,
      expectedAccessTokenHash,
      expectedNonce,
    );

    const jwk = protectedHeader.jwk as JWK;
    const thumbprint = await calculateJwkThumbprint(jwk, 'sha256');

    return ok(buildVerifiedDPoPProof(payload, thumbprint));
  } catch (cause) {
    if (cause instanceof AuthenticationError) {
      return err(cause);
    }
    const message = cause instanceof Error ? cause.message : 'DPoP verification failed';
    return err(new AuthenticationError(message, 'DPOP_INVALID'));
  }
}

/**
 * Validates required DPoP claims against expected values.
 *
 * @param payload - The decoded JWT payload
 * @param expectedMethod - Expected HTTP method
 * @param expectedUrl - Expected URL
 * @param expectedAth - Expected access token hash
 * @param expectedNonce - Expected nonce
 * @throws AuthenticationError if any claim does not match
 */
function validateDPoPClaims(
  payload: JWTPayload,
  expectedMethod: string,
  expectedUrl: string,
  expectedAth?: string,
  expectedNonce?: string,
): void {
  if (payload['htm'] !== expectedMethod) {
    throw new AuthenticationError(
      `DPoP htm mismatch: expected ${expectedMethod}`,
      'DPOP_HTM_MISMATCH',
    );
  }

  if (payload['htu'] !== expectedUrl) {
    throw new AuthenticationError(
      `DPoP htu mismatch: expected ${expectedUrl}`,
      'DPOP_HTU_MISMATCH',
    );
  }

  if (expectedAth !== undefined && payload['ath'] !== expectedAth) {
    throw new AuthenticationError('DPoP ath mismatch', 'DPOP_ATH_MISMATCH');
  }

  if (expectedNonce !== undefined && payload['nonce'] !== expectedNonce) {
    throw new AuthenticationError('DPoP nonce mismatch', 'DPOP_NONCE_MISMATCH');
  }

  if (typeof payload.jti !== 'string') {
    throw new AuthenticationError('DPoP proof missing jti', 'DPOP_MISSING_JTI');
  }

  if (typeof payload.iat !== 'number') {
    throw new AuthenticationError('DPoP proof missing iat', 'DPOP_MISSING_IAT');
  }
}

/**
 * Constructs a VerifiedDPoPProof from a JWT payload, handling optional fields
 * in a way compatible with exactOptionalPropertyTypes.
 *
 * @param payload - The decoded JWT payload
 * @param thumbprint - The JWK thumbprint of the proof key
 * @returns A VerifiedDPoPProof
 */
function buildVerifiedDPoPProof(payload: JWTPayload, thumbprint: string): VerifiedDPoPProof {
  const base = {
    jti: payload.jti as string,
    htm: payload['htm'] as string,
    htu: payload['htu'] as string,
    iat: payload.iat as number,
    thumbprint,
  };

  return {
    ...base,
    ...(typeof payload['ath'] === 'string' ? { ath: payload['ath'] } : {}),
    ...(typeof payload['nonce'] === 'string' ? { nonce: payload['nonce'] } : {}),
  };
}

import { createHash } from 'node:crypto';

import { ok, err } from '@bastion/auth-types';
import { AuthenticationError, InternalError, TOKEN_DEFAULTS } from '@bastion/auth-types';
import { SignJWT, jwtVerify, createLocalJWKSet } from 'jose';

import type { ES256KeyPair, JWKS } from './signing-keys.js';
import type { Result } from '@bastion/auth-types';
import type { JWTPayload } from 'jose';

/** Claims for an OIDC ID token. */
export interface IdTokenClaims {
  readonly sub: string;
  readonly email?: string;
  readonly name?: string;
  readonly tenant_id: string;
  readonly nonce?: string;
  readonly auth_time?: number;
}

/** Verified ID token payload. */
export interface VerifiedIdToken {
  readonly sub: string;
  readonly email?: string;
  readonly name?: string;
  readonly tenant_id: string;
  readonly nonce?: string;
  readonly auth_time?: number;
  readonly at_hash?: string;
  readonly iss: string;
  readonly aud: string;
  readonly exp: number;
  readonly iat: number;
}

/**
 * Computes the at_hash claim for an ID token per OIDC Core Section 3.3.2.11.
 * Uses the left half of the SHA-256 hash of the access token, base64url-encoded.
 *
 * @param accessToken - The access token string
 * @returns The base64url-encoded at_hash value
 */
export function computeAtHash(accessToken: string): string {
  const hash = createHash('sha256').update(accessToken).digest();
  const leftHalf = hash.subarray(0, hash.length / 2);
  return leftHalf.toString('base64url');
}

/**
 * Creates a signed OIDC ID token with at_hash claim.
 *
 * @param claims - The ID token claims
 * @param keyPair - The ES256 key pair for signing
 * @param issuer - Token issuer URI
 * @param audience - Client ID (audience)
 * @param accessToken - The corresponding access token (used to compute at_hash)
 * @returns Result containing the signed ID token JWT or an InternalError
 */
export async function createIdToken(
  claims: IdTokenClaims,
  keyPair: ES256KeyPair,
  issuer: string,
  audience: string,
  accessToken: string,
): Promise<Result<string, InternalError>> {
  try {
    const atHash = computeAtHash(accessToken);

    const payload: Record<string, unknown> = {
      tenant_id: claims.tenant_id,
      at_hash: atHash,
    };

    if (claims.email !== undefined) {
      payload['email'] = claims.email;
    }
    if (claims.name !== undefined) {
      payload['name'] = claims.name;
    }
    if (claims.nonce !== undefined) {
      payload['nonce'] = claims.nonce;
    }
    if (claims.auth_time !== undefined) {
      payload['auth_time'] = claims.auth_time;
    }

    const jwt = await new SignJWT(payload)
      .setProtectedHeader({ alg: 'ES256', kid: keyPair.kid, typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(issuer)
      .setAudience(audience)
      .setExpirationTime(TOKEN_DEFAULTS.idToken.expiresIn)
      .setIssuedAt()
      .sign(keyPair.privateKey);

    return ok(jwt);
  } catch (cause) {
    return err(
      new InternalError('Failed to create ID token', 'ID_TOKEN_CREATE_FAILED', {
        sub: claims.sub,
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

/**
 * Verifies and decodes an OIDC ID token.
 *
 * @param token - The ID token JWT string
 * @param jwks - The JWKS containing public keys for verification
 * @param issuer - Expected issuer
 * @param audience - Expected audience (client ID)
 * @returns Result containing the verified ID token payload or an AuthenticationError
 */
export async function verifyIdToken(
  token: string,
  jwks: JWKS,
  issuer: string,
  audience: string,
): Promise<Result<VerifiedIdToken, AuthenticationError>> {
  try {
    const keySet = createLocalJWKSet({ keys: [...jwks.keys] });
    const { payload } = await jwtVerify(token, keySet, {
      issuer,
      audience,
      algorithms: ['ES256'],
    });

    return ok(payloadToVerifiedIdToken(payload));
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'ID token verification failed';
    return err(new AuthenticationError(message, 'ID_TOKEN_INVALID'));
  }
}

/**
 * Maps a raw JWT payload to a VerifiedIdToken.
 *
 * @param payload - Raw JWT payload from jose
 * @returns Structured VerifiedIdToken
 */
function payloadToVerifiedIdToken(payload: JWTPayload): VerifiedIdToken {
  const base = {
    sub: payload.sub as string,
    tenant_id: payload['tenant_id'] as string,
    iss: payload.iss as string,
    aud: payload.aud as string,
    exp: payload.exp as number,
    iat: payload.iat as number,
  };

  return {
    ...base,
    ...(typeof payload['email'] === 'string' ? { email: payload['email'] } : {}),
    ...(typeof payload['name'] === 'string' ? { name: payload['name'] } : {}),
    ...(typeof payload['nonce'] === 'string' ? { nonce: payload['nonce'] } : {}),
    ...(typeof payload['auth_time'] === 'number' ? { auth_time: payload['auth_time'] } : {}),
    ...(typeof payload['at_hash'] === 'string' ? { at_hash: payload['at_hash'] } : {}),
  };
}

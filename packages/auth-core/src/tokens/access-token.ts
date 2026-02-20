import { ok, err } from '@bastion/auth-types';
import { AuthenticationError, InternalError, TOKEN_DEFAULTS } from '@bastion/auth-types';
import { SignJWT, jwtVerify, createLocalJWKSet } from 'jose';

import type { ES256KeyPair, JWKS } from './signing-keys.js';
import type { Result } from '@bastion/auth-types';
import type { JWTPayload } from 'jose';

/** Claims included in a Bastion access token. */
export interface AccessTokenClaims {
  readonly sub: string;
  readonly tenant_id: string;
  readonly scopes: ReadonlyArray<string>;
  readonly client_id?: string;
  readonly email?: string;
  readonly display_name?: string;
}

/** Verified access token payload. */
export interface VerifiedAccessToken {
  readonly sub: string;
  readonly tenant_id: string;
  readonly scopes: ReadonlyArray<string>;
  readonly client_id?: string;
  readonly email?: string;
  readonly display_name?: string;
  readonly iss: string;
  readonly aud: string;
  readonly exp: number;
  readonly iat: number;
  readonly jti: string;
}

/**
 * Creates a signed ES256 JWT access token with the given claims.
 *
 * @param claims - The access token claims (sub, tenant_id, scopes)
 * @param keyPair - The ES256 key pair used for signing
 * @param issuer - The token issuer URI
 * @param jti - Unique token identifier
 * @returns Result containing the signed JWT string or an InternalError
 */
export async function createAccessToken(
  claims: AccessTokenClaims,
  keyPair: ES256KeyPair,
  issuer: string,
  jti: string,
): Promise<Result<string, InternalError>> {
  try {
    const jwt = await new SignJWT({
      tenant_id: claims.tenant_id,
      scopes: claims.scopes as string[],
      ...(claims.client_id !== undefined ? { client_id: claims.client_id } : {}),
      ...(claims.email !== undefined ? { email: claims.email } : {}),
      ...(claims.display_name !== undefined ? { display_name: claims.display_name } : {}),
    })
      .setProtectedHeader({ alg: 'ES256', kid: keyPair.kid, typ: 'at+jwt' })
      .setSubject(claims.sub)
      .setIssuer(issuer)
      .setAudience(TOKEN_DEFAULTS.accessToken.audience)
      .setExpirationTime(TOKEN_DEFAULTS.accessToken.expiresIn)
      .setIssuedAt()
      .setJti(jti)
      .sign(keyPair.privateKey);

    return ok(jwt);
  } catch (cause) {
    return err(
      new InternalError('Failed to create access token', 'TOKEN_CREATE_FAILED', {
        sub: claims.sub,
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}

/**
 * Verifies and decodes an ES256 JWT access token.
 *
 * @param token - The JWT string to verify
 * @param jwks - The JWKS containing public keys for verification
 * @param issuer - Expected issuer claim
 * @returns Result containing the verified payload or an AuthenticationError
 */
export async function verifyAccessToken(
  token: string,
  jwks: JWKS,
  issuer: string,
): Promise<Result<VerifiedAccessToken, AuthenticationError>> {
  try {
    const keySet = createLocalJWKSet({ keys: [...jwks.keys] });
    const { payload } = await jwtVerify(token, keySet, {
      issuer,
      audience: TOKEN_DEFAULTS.accessToken.audience,
      algorithms: ['ES256'],
      typ: 'at+jwt',
    });

    return ok(payloadToVerifiedAccessToken(payload));
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Token verification failed';
    return err(new AuthenticationError(message, 'TOKEN_INVALID'));
  }
}

/**
 * Maps a raw JWT payload to a VerifiedAccessToken.
 *
 * @param payload - Raw JWT payload from jose
 * @returns Structured VerifiedAccessToken
 */
function payloadToVerifiedAccessToken(payload: JWTPayload): VerifiedAccessToken {
  const result: VerifiedAccessToken = {
    sub: payload.sub as string,
    tenant_id: payload['tenant_id'] as string,
    scopes: payload['scopes'] as string[],
    iss: payload.iss as string,
    aud: payload.aud as string,
    exp: payload.exp as number,
    iat: payload.iat as number,
    jti: payload.jti as string,
  };

  let enriched = result;
  if (typeof payload['client_id'] === 'string') {
    enriched = { ...enriched, client_id: payload['client_id'] };
  }
  if (typeof payload['email'] === 'string') {
    enriched = { ...enriched, email: payload['email'] };
  }
  if (typeof payload['display_name'] === 'string') {
    enriched = { ...enriched, display_name: payload['display_name'] };
  }

  return enriched;
}

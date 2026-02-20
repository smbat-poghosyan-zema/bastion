import { AuthenticationError } from '@bastion/auth-types';

import { createAccessToken, verifyAccessToken } from './access-token.js';
import { createDPoPProof, verifyDPoPProof } from './dpop.js';
import { createIdToken, verifyIdToken } from './id-token.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  createRefreshTokenFamily,
  validateRefreshTokenReuse,
} from './refresh-token.js';
import { buildJWKS } from './signing-keys.js';

import type { AccessTokenClaims, VerifiedAccessToken } from './access-token.js';
import type { DPoPProofConfig, VerifiedDPoPProof } from './dpop.js';
import type { IdTokenClaims, VerifiedIdToken } from './id-token.js';
import type {
  RefreshTokenPair,
  RefreshTokenFamily,
  ReuseValidationResult,
} from './refresh-token.js';
import type { ES256KeyPair, JWKS } from './signing-keys.js';
import type { InternalError } from '@bastion/auth-types';
import type { Result } from '@bastion/auth-types';

/** Configuration for the token service. */
export interface TokenServiceConfig {
  readonly issuer: string;
  readonly keyPair: ES256KeyPair;
}

/** Unified token service providing all token operations. */
export interface TokenService {
  /**
   * Creates a signed access token.
   *
   * @param claims - Access token claims
   * @param jti - Unique token identifier
   * @returns Result with the signed JWT or an error
   */
  createAccessToken(claims: AccessTokenClaims, jti: string): Promise<Result<string, InternalError>>;

  /**
   * Verifies an access token.
   *
   * @param token - JWT string to verify
   * @returns Result with verified payload or an error
   */
  verifyAccessToken(token: string): Promise<Result<VerifiedAccessToken, AuthenticationError>>;

  /**
   * Creates a signed ID token.
   *
   * @param claims - ID token claims
   * @param audience - Client ID
   * @param accessToken - Corresponding access token for at_hash
   * @returns Result with the signed JWT or an error
   */
  createIdToken(
    claims: IdTokenClaims,
    audience: string,
    accessToken: string,
  ): Promise<Result<string, InternalError>>;

  /**
   * Verifies an ID token.
   *
   * @param token - JWT string to verify
   * @param audience - Expected client ID
   * @returns Result with verified payload or an error
   */
  verifyIdToken(
    token: string,
    audience: string,
  ): Promise<Result<VerifiedIdToken, AuthenticationError>>;

  /**
   * Generates a new refresh token.
   *
   * @returns Result with token/hash pair or an error
   */
  generateRefreshToken(): Result<RefreshTokenPair, InternalError>;

  /**
   * Hashes a refresh token for storage.
   *
   * @param token - Raw refresh token
   * @returns The SHA-256 hash
   */
  hashRefreshToken(token: string): string;

  /**
   * Creates a refresh token family.
   *
   * @param familyId - Family identifier
   * @param tokenHash - Hash of the initial token
   * @returns Result with family record or an error
   */
  createRefreshTokenFamily(
    familyId: string,
    tokenHash: string,
  ): Result<RefreshTokenFamily, InternalError>;

  /**
   * Validates refresh token reuse.
   *
   * @param presentedHash - Hash of presented token
   * @param family - Token family to check against
   * @returns Result with validation outcome or an error
   */
  validateRefreshTokenReuse(
    presentedHash: string,
    family: RefreshTokenFamily,
  ): Result<ReuseValidationResult, AuthenticationError>;

  /**
   * Creates a DPoP proof.
   *
   * @param config - DPoP proof parameters
   * @param jti - Unique proof identifier
   * @returns Result with signed proof JWT or an error
   */
  createDPoPProof(config: DPoPProofConfig, jti: string): Promise<Result<string, InternalError>>;

  /**
   * Verifies a DPoP proof.
   *
   * @param proof - DPoP proof JWT
   * @param expectedMethod - Expected HTTP method
   * @param expectedUrl - Expected URL
   * @param expectedAth - Expected access token hash
   * @param expectedNonce - Expected nonce
   * @returns Result with verified proof or an error
   */
  verifyDPoPProof(
    proof: string,
    expectedMethod: string,
    expectedUrl: string,
    expectedAth?: string,
    expectedNonce?: string,
  ): Promise<Result<VerifiedDPoPProof, AuthenticationError>>;

  /**
   * Returns the JWKS for this service's key pair.
   *
   * @returns Result with the JWKS or an error
   */
  getJWKS(): Promise<Result<JWKS, InternalError>>;
}

/**
 * Creates a TokenService instance with all token operations.
 *
 * @param config - Service configuration (issuer, key pair)
 * @returns The configured TokenService
 */
export function createTokenService(config: TokenServiceConfig): TokenService {
  return {
    createAccessToken: (claims, jti) =>
      createAccessToken(claims, config.keyPair, config.issuer, jti),

    verifyAccessToken: async (token) => {
      const jwksResult = await buildJWKS([config.keyPair]);
      if (jwksResult._tag === 'Err') {
        return {
          _tag: 'Err',
          error: new AuthenticationError('JWKS build failed', 'TOKEN_JWKS_FAILED'),
        };
      }
      return verifyAccessToken(token, jwksResult.value, config.issuer);
    },

    createIdToken: (claims, audience, accessToken) =>
      createIdToken(claims, config.keyPair, config.issuer, audience, accessToken),

    verifyIdToken: async (token, audience) => {
      const jwksResult = await buildJWKS([config.keyPair]);
      if (jwksResult._tag === 'Err') {
        return {
          _tag: 'Err',
          error: new AuthenticationError('JWKS build failed', 'TOKEN_JWKS_FAILED'),
        };
      }
      return verifyIdToken(token, jwksResult.value, config.issuer, audience);
    },

    generateRefreshToken: () => generateRefreshToken(),

    hashRefreshToken: (token) => hashRefreshToken(token),

    createRefreshTokenFamily: (familyId, tokenHash) =>
      createRefreshTokenFamily(familyId, tokenHash),

    validateRefreshTokenReuse: (presentedHash, family) =>
      validateRefreshTokenReuse(presentedHash, family),

    createDPoPProof: (dpopConfig, jti) =>
      createDPoPProof(dpopConfig, config.keyPair.privateKey, config.keyPair.publicKey, jti),

    verifyDPoPProof: (proof, method, url, ath, nonce) =>
      verifyDPoPProof(proof, method, url, ath, nonce),

    getJWKS: () => buildJWKS([config.keyPair]),
  };
}

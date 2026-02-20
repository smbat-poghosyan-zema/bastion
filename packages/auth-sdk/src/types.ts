import type { TokenResponse, UserInfoResponse } from '@bastion/auth-types';
import type { JWTVerifyGetKey, JWTVerifyResult } from 'jose';

/** Configuration for the Bastion SDK client. */
export interface BastionClientConfig {
  /** Base URL of the Bastion auth server (e.g., "https://auth.example.com"). */
  readonly baseUrl: string;
  /** Tenant ID to include in requests. */
  readonly tenantId: string;
  /** Optional custom fetch implementation for testing or environments without global fetch. */
  readonly fetch?: typeof globalThis.fetch | undefined;
}

/** Input for the sign-in operation. */
export interface SignInInput {
  /** User email address. */
  readonly email: string;
  /** User password. */
  readonly password: string;
}

/** Input for the sign-up operation. */
export interface SignUpInput {
  /** User email address. */
  readonly email: string;
  /** User password (min 12, max 128 characters). */
  readonly password: string;
  /** Display name for the user. */
  readonly displayName: string;
}

/** Input for refreshing tokens. */
export interface RefreshTokensInput {
  /** The refresh token to exchange for new tokens. */
  readonly refreshToken: string;
}

/** Input for revoking a token. */
export interface RevokeTokenInput {
  /** The token to revoke. */
  readonly token: string;
  /** Optional hint about the token type being revoked. */
  readonly tokenTypeHint?: 'refresh_token' | 'access_token' | undefined;
}

/** Input for the logout operation. */
export interface LogoutInput {
  /** Access token for the Authorization header. */
  readonly accessToken: string;
  /** Optional refresh token to revoke on logout. */
  readonly refreshToken?: string | undefined;
}

/** Input for fetching user info. */
export interface GetUserInfoInput {
  /** Access token for the Authorization header. */
  readonly accessToken: string;
}

/** Configuration for local access token verification using JWKS. */
export interface VerifyAccessTokenConfig {
  /** JWKS endpoint URL (e.g., "https://auth.example.com/.well-known/jwks.json"). */
  readonly jwksUrl: string;
  /** Expected issuer claim. */
  readonly issuer: string;
  /** Expected audience claim. */
  readonly audience: string;
}

/** Verified access token payload. */
export interface VerifiedToken {
  /** JWT payload and header from jose verification. */
  readonly payload: JWTVerifyResult['payload'];
  /** JWT protected header. */
  readonly protectedHeader: JWTVerifyResult['protectedHeader'];
}

/** Error information returned from the Bastion API. */
export interface BastionApiErrorInfo {
  /** Machine-readable error code. */
  readonly code: string;
  /** Human-readable error message. */
  readonly message: string;
  /** HTTP status code. */
  readonly statusCode: number;
  /** Optional validation error details. */
  readonly details?: ReadonlyArray<{ field: string; message: string }> | undefined;
  /** Optional retry-after value in seconds (for rate limiting). */
  readonly retryAfter?: number | undefined;
}

/** The Bastion client interface returned by createBastionClient. */
export interface BastionClient {
  /**
   * Authenticates a user with email and password.
   *
   * @param input - Sign-in credentials
   * @returns Token response containing access token, refresh token, etc.
   * @throws BastionApiError on API errors
   */
  signIn(input: SignInInput): Promise<TokenResponse>;

  /**
   * Registers a new user.
   *
   * @param input - Sign-up details
   * @returns Token response for the newly created user
   * @throws BastionApiError on API errors
   */
  signUp(input: SignUpInput): Promise<TokenResponse>;

  /**
   * Exchanges a refresh token for new tokens.
   *
   * @param input - Refresh token input
   * @returns New token response with rotated refresh token
   * @throws BastionApiError on API errors
   */
  refreshTokens(input: RefreshTokensInput): Promise<TokenResponse>;

  /**
   * Revokes a token (access or refresh).
   *
   * @param input - Token to revoke
   * @throws BastionApiError on API errors
   */
  revokeToken(input: RevokeTokenInput): Promise<void>;

  /**
   * Logs out the user, optionally revoking the refresh token.
   *
   * @param input - Logout input with access token and optional refresh token
   * @throws BastionApiError on API errors
   */
  logout(input: LogoutInput): Promise<void>;

  /**
   * Retrieves the authenticated user's profile information.
   *
   * @param input - Input containing the access token
   * @returns User info response
   * @throws BastionApiError on API errors
   */
  getUserInfo(input: GetUserInfoInput): Promise<UserInfoResponse>;

  /**
   * Verifies an access token locally using the JWKS endpoint.
   *
   * @param token - The JWT access token string to verify
   * @param config - JWKS verification configuration
   * @returns Verified token payload and header
   * @throws BastionApiError if verification fails
   */
  verifyAccessToken(token: string, config: VerifyAccessTokenConfig): Promise<VerifiedToken>;
}

/** Options for the Fastify auth plugin. */
export interface FastifyAuthPluginOptions {
  /** JWKS endpoint URL for token verification. */
  readonly jwksUrl: string;
  /** Expected JWT issuer. */
  readonly issuer: string;
  /** Expected JWT audience. */
  readonly audience: string;
  /** Optional custom key retrieval function (for testing). */
  readonly getKey?: JWTVerifyGetKey | undefined;
}

/** Options for the Express auth middleware. */
export interface ExpressAuthMiddlewareOptions {
  /** JWKS endpoint URL for token verification. */
  readonly jwksUrl: string;
  /** Expected JWT issuer. */
  readonly issuer: string;
  /** Expected JWT audience. */
  readonly audience: string;
  /** Optional custom key retrieval function (for testing). */
  readonly getKey?: JWTVerifyGetKey | undefined;
}

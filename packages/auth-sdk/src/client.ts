import { API_VERSION } from '@bastion/auth-types';
import { createRemoteJWKSet, jwtVerify } from 'jose';

import { BastionApiError } from './errors.js';

import type {
  BastionClient,
  BastionClientConfig,
  GetUserInfoInput,
  LogoutInput,
  RefreshTokensInput,
  RevokeTokenInput,
  SignInInput,
  SignUpInput,
  VerifiedToken,
  VerifyAccessTokenConfig,
} from './types.js';
import type { TokenResponse, UserInfoResponse } from '@bastion/auth-types';

/**
 * Sends an HTTP request to the Bastion API and handles error responses.
 *
 * @param baseUrl - The Bastion server base URL
 * @param path - API path (without version prefix)
 * @param tenantId - Tenant ID header value
 * @param options - Fetch request options
 * @param fetchFn - The fetch implementation to use
 * @returns The raw Response object
 * @throws BastionApiError if the response indicates an error
 */
async function apiRequest(
  baseUrl: string,
  path: string,
  tenantId: string,
  options: RequestInit,
  fetchFn: typeof globalThis.fetch,
): Promise<Response> {
  const url = `${baseUrl}/api/${API_VERSION}${path}`;
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-tenant-id': tenantId,
    ...(options.headers as Record<string, string> | undefined),
  };

  const response = await fetchFn(url, { ...options, headers });

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const errorInfo = parseErrorBody(body, response.status);
    throw new BastionApiError(
      errorInfo.message,
      errorInfo.code,
      errorInfo.statusCode,
      errorInfo.details,
      errorInfo.retryAfter,
    );
  }

  return response;
}

/**
 * Parses an error response body into structured error info.
 *
 * @param body - The parsed JSON body from the error response
 * @param statusCode - The HTTP status code
 * @returns Structured error information
 */
function parseErrorBody(
  body: unknown,
  statusCode: number,
): {
  code: string;
  message: string;
  statusCode: number;
  details?: ReadonlyArray<{ field: string; message: string }> | undefined;
  retryAfter?: number | undefined;
} {
  if (
    body !== null &&
    typeof body === 'object' &&
    'error' in body &&
    typeof (body as Record<string, unknown>)['error'] === 'object' &&
    (body as Record<string, unknown>)['error'] !== null
  ) {
    const errorObj = (body as { error: Record<string, unknown> }).error;
    return {
      code: typeof errorObj['code'] === 'string' ? errorObj['code'] : 'UNKNOWN_ERROR',
      message: typeof errorObj['message'] === 'string' ? errorObj['message'] : 'Unknown error',
      statusCode,
      details: Array.isArray(errorObj['details'])
        ? (errorObj['details'] as ReadonlyArray<{ field: string; message: string }>)
        : undefined,
      retryAfter: typeof errorObj['retryAfter'] === 'number' ? errorObj['retryAfter'] : undefined,
    };
  }
  return {
    code: 'UNKNOWN_ERROR',
    message: `Request failed with status ${String(statusCode)}`,
    statusCode,
  };
}

/**
 * Creates a Bastion SDK client for interacting with the Bastion auth server.
 *
 * @param config - Client configuration including base URL and tenant ID
 * @returns A BastionClient instance with methods for auth operations
 *
 * @example
 * ```typescript
 * const client = createBastionClient({
 *   baseUrl: 'https://auth.example.com',
 *   tenantId: 'tenant-123',
 * });
 *
 * const tokens = await client.signIn({ email: 'user@example.com', password: 'securePassword123' });
 * ```
 */
export function createBastionClient(config: BastionClientConfig): BastionClient {
  const { baseUrl, tenantId } = config;
  const fetchFn = config.fetch ?? globalThis.fetch;

  /**
   * Authenticates a user with email and password.
   *
   * @param input - Sign-in credentials
   * @returns Token response containing access token, refresh token, etc.
   * @throws BastionApiError on API errors
   */
  async function signIn(input: SignInInput): Promise<TokenResponse> {
    const response = await apiRequest(
      baseUrl,
      '/auth/sign-in',
      tenantId,
      { method: 'POST', body: JSON.stringify(input) },
      fetchFn,
    );
    return (await response.json()) as TokenResponse;
  }

  /**
   * Registers a new user.
   *
   * @param input - Sign-up details
   * @returns Token response for the newly created user
   * @throws BastionApiError on API errors
   */
  async function signUp(input: SignUpInput): Promise<TokenResponse> {
    const response = await apiRequest(
      baseUrl,
      '/auth/sign-up',
      tenantId,
      { method: 'POST', body: JSON.stringify(input) },
      fetchFn,
    );
    return (await response.json()) as TokenResponse;
  }

  /**
   * Exchanges a refresh token for new tokens.
   *
   * @param input - Refresh token input
   * @returns New token response with rotated refresh token
   * @throws BastionApiError on API errors
   */
  async function refreshTokens(input: RefreshTokensInput): Promise<TokenResponse> {
    const response = await apiRequest(
      baseUrl,
      '/auth/refresh',
      tenantId,
      { method: 'POST', body: JSON.stringify(input) },
      fetchFn,
    );
    return (await response.json()) as TokenResponse;
  }

  /**
   * Revokes a token (access or refresh).
   *
   * @param input - Token to revoke
   * @throws BastionApiError on API errors
   */
  async function revokeToken(input: RevokeTokenInput): Promise<void> {
    await apiRequest(
      baseUrl,
      '/auth/revoke',
      tenantId,
      { method: 'POST', body: JSON.stringify(input) },
      fetchFn,
    );
  }

  /**
   * Logs out the user, optionally revoking the refresh token.
   *
   * @param input - Logout input with access token and optional refresh token
   * @throws BastionApiError on API errors
   */
  async function logout(input: LogoutInput): Promise<void> {
    const body: Record<string, string> = {};
    if (input.refreshToken !== undefined) {
      body['refreshToken'] = input.refreshToken;
    }
    await apiRequest(
      baseUrl,
      '/auth/logout',
      tenantId,
      {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { authorization: `Bearer ${input.accessToken}` },
      },
      fetchFn,
    );
  }

  /**
   * Retrieves the authenticated user's profile information.
   *
   * @param input - Input containing the access token
   * @returns User info response
   * @throws BastionApiError on API errors
   */
  async function getUserInfo(input: GetUserInfoInput): Promise<UserInfoResponse> {
    const response = await apiRequest(
      baseUrl,
      '/auth/userinfo',
      tenantId,
      {
        method: 'GET',
        headers: { authorization: `Bearer ${input.accessToken}` },
      },
      fetchFn,
    );
    return (await response.json()) as UserInfoResponse;
  }

  /**
   * Verifies an access token locally using the JWKS endpoint.
   *
   * @param token - The JWT access token string to verify
   * @param verifyConfig - JWKS verification configuration
   * @returns Verified token payload and header
   * @throws BastionApiError if verification fails
   */
  async function verifyAccessToken(
    token: string,
    verifyConfig: VerifyAccessTokenConfig,
  ): Promise<VerifiedToken> {
    try {
      const jwks = createRemoteJWKSet(new URL(verifyConfig.jwksUrl));
      const result = await jwtVerify(token, jwks, {
        issuer: verifyConfig.issuer,
        audience: verifyConfig.audience,
      });
      return {
        payload: result.payload,
        protectedHeader: result.protectedHeader,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Token verification failed';
      throw new BastionApiError(message, 'TOKEN_VERIFICATION_FAILED', 401);
    }
  }

  return {
    signIn,
    signUp,
    refreshTokens,
    revokeToken,
    logout,
    getUserInfo,
    verifyAccessToken,
  };
}

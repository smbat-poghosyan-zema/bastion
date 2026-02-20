import { randomBytes } from 'node:crypto';

import { ok, err, InternalError } from '@bastion/auth-types';
import { Google, generateCodeVerifier, generateState } from 'arctic';
import { decodeJwt } from 'jose';

import type { Result } from '@bastion/auth-types';

/** Configuration for the social provider adapter. */
export interface SocialProviderConfig {
  /** The OAuth client ID registered with the provider. */
  readonly clientId: string;
  /** The OAuth client secret registered with the provider. */
  readonly clientSecret: string;
  /** The callback URL that the provider redirects to after authentication. */
  readonly callbackUrl: string;
}

/** Backward-compat alias for SocialProviderConfig. */
export type OIDCClientConfig = SocialProviderConfig;

/** User info extracted from the social provider. */
export interface OIDCUserInfo {
  /** The provider's unique subject identifier. */
  readonly sub: string;
  /** The user's email from the provider. */
  readonly email: string | undefined;
  /** Whether the email has been verified by the provider. */
  readonly emailVerified: boolean;
  /** The user's display name from the provider. */
  readonly name: string | undefined;
  /** The user's profile picture URL from the provider. */
  readonly picture: string | undefined;
  /** Raw claims from the ID token and userinfo endpoint. */
  readonly rawProfile: Record<string, unknown>;
}

/** Parameters for building an authorization URL. */
export interface AuthorizationUrlParams {
  /** PKCE code verifier (used to derive the code challenge). */
  readonly codeVerifier: string;
  /** OAuth state parameter for CSRF protection. */
  readonly state: string;
  /** OAuth nonce parameter for ID token validation. */
  readonly nonce: string;
  /** Additional scopes beyond openid, profile, email. */
  readonly scopes?: ReadonlyArray<string>;
}

/** Result of exchanging an authorization code. */
export interface CodeExchangeResult {
  /** The user info extracted from the exchange. */
  readonly userInfo: OIDCUserInfo;
  /** The raw access token from the provider (for userinfo calls). */
  readonly providerAccessToken: string | undefined;
}

/** Public interface for the social provider client. */
export interface SocialProviderClient {
  /**
   * Builds an authorization URL for redirecting the user to the social provider.
   * @param params - Authorization URL parameters including PKCE and state.
   * @returns The authorization URL string to redirect to.
   */
  readonly buildAuthorizationUrl: (
    params: AuthorizationUrlParams,
  ) => Promise<Result<string, InternalError>>;

  /**
   * Exchanges an authorization code for tokens and extracts user info.
   * @param callbackUrl - The full callback URL with query parameters.
   * @param codeVerifier - The PKCE code verifier from the authorization request.
   * @param state - The state parameter from the authorization request.
   * @param nonce - The nonce parameter from the authorization request.
   * @returns The exchanged user info and provider access token.
   */
  readonly exchangeCode: (
    callbackUrl: string,
    codeVerifier: string,
    state: string,
    nonce: string,
  ) => Promise<Result<CodeExchangeResult, InternalError>>;
}

/** Backward-compat alias for SocialProviderClient. */
export type OIDCClient = SocialProviderClient;

/** Google userinfo endpoint URL. */
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

/**
 * Creates a social provider client backed by Arctic's Google implementation.
 *
 * @param config - Social provider configuration (clientId, clientSecret, callbackUrl).
 * @returns A SocialProviderClient instance.
 */
export function createSocialProvider(config: SocialProviderConfig): SocialProviderClient {
  const google = new Google(config.clientId, config.clientSecret, config.callbackUrl);

  /**
   * Builds an authorization URL using Arctic's Google provider.
   * @param params - PKCE, state, nonce, and optional extra scopes.
   * @returns Result containing the authorization URL string.
   */
  async function buildAuthorizationUrl(
    params: AuthorizationUrlParams,
  ): Promise<Result<string, InternalError>> {
    try {
      const scopes = ['openid', 'profile', 'email', ...(params.scopes ?? [])];
      const url = google.createAuthorizationURL(params.state, params.codeVerifier, scopes);
      return ok(url.toString());
    } catch (error) {
      return err(
        new InternalError('Failed to build authorization URL', 'SOCIAL_AUTH_URL_FAILED', {
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  /**
   * Exchanges an authorization code for tokens and returns user info.
   *
   * The code is extracted from the callbackUrl query string. The ID token
   * is decoded (not verified) because it was received directly from Google's
   * token endpoint over TLS — the transport layer provides authenticity.
   *
   * @param callbackUrl - Full callback URL containing the `code` query param.
   * @param codeVerifier - PKCE code verifier from the initiating request.
   * @param _state - OAuth state (consumed upstream; not re-validated here).
   * @param _nonce - OAuth nonce (carried for interface parity; not re-validated here).
   * @returns Result containing userInfo and providerAccessToken.
   */
  async function exchangeCode(
    callbackUrl: string,
    codeVerifier: string,
    _state: string,
    _nonce: string,
  ): Promise<Result<CodeExchangeResult, InternalError>> {
    try {
      const url = new URL(callbackUrl);
      const code = url.searchParams.get('code');

      if (code === null) {
        return err(
          new InternalError(
            'Missing `code` parameter in callback URL',
            'SOCIAL_CODE_EXCHANGE_FAILED',
            { callbackUrl },
          ),
        );
      }

      const tokens = await google.validateAuthorizationCode(code, codeVerifier);

      // SECURITY: We use decodeJwt (not verifyJwt) because the ID token was
      // received directly from Google's token endpoint over TLS. We trust the
      // transport channel rather than performing signature verification, which
      // would require fetching Google's public JWKS on every login.
      const idTokenString = tokens.idToken();
      const idClaims = decodeJwt(idTokenString) as Record<string, unknown>;

      // WHY: Supplement ID token claims with userinfo endpoint data to ensure
      // we always have the most complete user profile even when some OIDC
      // claims are omitted from the token response.
      let userinfoClaims: Record<string, unknown> = {};
      const accessToken = tokens.accessToken();
      try {
        const userinfoResponse = await fetch(GOOGLE_USERINFO_URL, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (userinfoResponse.ok) {
          userinfoClaims = (await userinfoResponse.json()) as Record<string, unknown>;
        }
      } catch {
        // Non-fatal: fall back to ID token claims only
      }

      const merged: Record<string, unknown> = { ...idClaims, ...userinfoClaims };

      // SAFETY: Standard OIDC claims are narrowed from `unknown` here based on
      // their well-known spec types. Runtime validation happens upstream via Zod.
      const userInfo: OIDCUserInfo = {
        sub: (merged['sub'] as string | undefined) ?? '',
        email: merged['email'] as string | undefined,
        emailVerified: (merged['email_verified'] as boolean | undefined) ?? false,
        name: merged['name'] as string | undefined,
        picture: merged['picture'] as string | undefined,
        rawProfile: merged,
      };

      return ok({ userInfo, providerAccessToken: accessToken });
    } catch (error) {
      return err(
        new InternalError('Failed to exchange authorization code', 'SOCIAL_CODE_EXCHANGE_FAILED', {
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  return { buildAuthorizationUrl, exchangeCode };
}

/** Backward-compat alias — createOIDCClient now delegates to createSocialProvider. */
export const createOIDCClient = createSocialProvider;

/**
 * Generates a PKCE code verifier using Arctic's implementation.
 * @returns A cryptographically random PKCE code verifier string.
 */
export function generatePKCECodeVerifier(): string {
  return generateCodeVerifier();
}

/**
 * Generates a random OAuth state parameter using Arctic's implementation.
 * @returns A cryptographically random state string.
 */
export function generateOAuthState(): string {
  return generateState();
}

/**
 * Generates a random OAuth nonce parameter.
 * @returns A cryptographically random base64url-encoded nonce string.
 */
export function generateOAuthNonce(): string {
  return randomBytes(32).toString('base64url');
}

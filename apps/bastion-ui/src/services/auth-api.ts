import type {
  SignInRequest,
  SignInResult,
  SignUpRequest,
  TokenResponse,
  RefreshTokenRequest,
  RevokeTokenRequest,
  RegisterTenantRequest,
  SocialAuthorizeRequest,
  SocialAuthorizeResponse,
  LinkedAccountsResponse,
} from '@bastion/auth-types';

import { apiClient } from '@/lib/api-client';


const BASE = '/api/v1/auth';

/** Response shape for POST /api/v1/auth/register-tenant. */
export interface RegisterTenantResponse {
  readonly data: {
    readonly tokens: TokenResponse;
    readonly tenant: {
      readonly id: string;
      readonly name: string;
      readonly slug: string;
      readonly plan: string;
    };
    readonly user: {
      readonly id: string;
      readonly email: string;
      readonly displayName: string;
    };
  };
}

/** Auth API service for public authentication endpoints. */
export const authApi = {
  /** Sign in with email and password. May return MFA challenge. */
  signIn(body: SignInRequest): Promise<SignInResult> {
    return apiClient.post<SignInResult>(`${BASE}/sign-in`, body, { skipAuth: true });
  },

  /** Register a new user account. */
  signUp(body: SignUpRequest): Promise<TokenResponse> {
    return apiClient.post<TokenResponse>(`${BASE}/sign-up`, body, { skipAuth: true });
  },

  /** Refresh the access token using a refresh token. */
  refreshTokens(body: RefreshTokenRequest): Promise<TokenResponse> {
    return apiClient.post<TokenResponse>(`${BASE}/refresh`, body, { skipAuth: true });
  },

  /** Revoke a specific token. */
  revokeToken(body: RevokeTokenRequest): Promise<{ success: boolean }> {
    return apiClient.post<{ success: boolean }>(`${BASE}/revoke`, body);
  },

  /** Log out the current user. */
  logout(refreshToken?: string): Promise<{ success: boolean }> {
    return apiClient.post<{ success: boolean }>(`${BASE}/logout`, { refreshToken });
  },

  /** Request a password reset email. */
  requestPasswordReset(email: string): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>(`${BASE}/password-reset/request`, { email }, { skipAuth: true });
  },

  /** Confirm a password reset with the token and new password. */
  confirmPasswordReset(token: string, newPassword: string): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>(`${BASE}/password-reset/confirm`, { token, newPassword }, { skipAuth: true });
  },

  /** Verify an email address with the verification token. */
  verifyEmail(token: string): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>(`${BASE}/verify-email`, { token }, { skipAuth: true });
  },

  /** Register a new tenant with an initial owner account. */
  registerTenant(body: RegisterTenantRequest): Promise<RegisterTenantResponse> {
    return apiClient.post<RegisterTenantResponse>(`${BASE}/register-tenant`, body, { skipAuth: true });
  },

  /** Initiate a social sign-in flow and get the redirect URL. */
  socialAuthorize(body: SocialAuthorizeRequest): Promise<SocialAuthorizeResponse> {
    return apiClient.post<SocialAuthorizeResponse>(`${BASE}/social/authorize`, body, { skipAuth: true });
  },

  /** Exchange a social auth ticket for tokens. */
  exchangeSocialTicket(ticket: string): Promise<TokenResponse> {
    return apiClient.post<TokenResponse>(`${BASE}/social/exchange-ticket`, { ticket }, { skipAuth: true });
  },

  /** List linked social accounts for the current user. */
  listSocialAccounts(): Promise<LinkedAccountsResponse> {
    return apiClient.get<LinkedAccountsResponse>(`${BASE}/social/accounts`);
  },

  /** Unlink a social account from the current user. */
  unlinkSocialAccount(id: string): Promise<{ success: boolean }> {
    return apiClient.del<{ success: boolean }>(`${BASE}/social/accounts/${id}`);
  },
};

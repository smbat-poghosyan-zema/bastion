import { z } from 'zod';

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../constants.js';

/** Schema for sign-in request body. */
export const signInRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/** Schema for sign-up request body. */
export const signUpRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
  displayName: z.string().min(1).max(255),
});

/** Schema for refresh token request body. */
export const refreshTokenRequestSchema = z.object({
  refreshToken: z.string().min(1),
});

/** Schema for revoke token request body. */
export const revokeTokenRequestSchema = z.object({
  token: z.string().min(1),
  tokenTypeHint: z.enum(['refresh_token', 'access_token']).optional(),
});

/** Schema for logout request body. */
export const logoutRequestSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

/** Schema for authorize request (OIDC authorization endpoint). */
export const authorizeRequestSchema = z.object({
  responseType: z.literal('code'),
  clientId: z.string().uuid(),
  redirectUri: z.string().url(),
  scope: z.string().min(1),
  state: z.string().min(1),
  codeChallenge: z.string().min(1),
  codeChallengeMethod: z.enum(['S256', 'plain']).default('S256'),
  nonce: z.string().min(1).optional(),
});

/** Sign-in request body. */
export type SignInRequest = z.infer<typeof signInRequestSchema>;

/** Sign-up request body. */
export type SignUpRequest = z.infer<typeof signUpRequestSchema>;

/** Refresh token request body. */
export type RefreshTokenRequest = z.infer<typeof refreshTokenRequestSchema>;

/** Revoke token request body. */
export type RevokeTokenRequest = z.infer<typeof revokeTokenRequestSchema>;

/** Logout request body. */
export type LogoutRequest = z.infer<typeof logoutRequestSchema>;

/** Authorize request parameters. */
export type AuthorizeRequest = z.infer<typeof authorizeRequestSchema>;

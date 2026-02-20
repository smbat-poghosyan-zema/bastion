/** Default configuration for JWT access tokens. */
export const TOKEN_DEFAULTS = {
  accessToken: {
    algorithm: 'ES256' as const,
    expiresIn: '15m',
    audience: 'bastion-api',
  },
  refreshToken: {
    length: 64,
    expiresIn: '7d',
    rotationEnabled: true,
    reuseDetection: true,
  },
  idToken: {
    algorithm: 'ES256' as const,
    expiresIn: '1h',
  },
} as const;

/** Default configuration for auth cookies. */
export const COOKIE_DEFAULTS = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 60 * 60 * 24,
} as const;

/** Maximum failed login attempts before account lockout. */
export const MAX_LOGIN_ATTEMPTS = 5;

/** Duration of account lockout after max login attempts (15 minutes in ms). */
export const LOGIN_LOCKOUT_DURATION_MS = 900_000;

/** Minimum allowed password length. */
export const PASSWORD_MIN_LENGTH = 12;

/** Maximum allowed password length. */
export const PASSWORD_MAX_LENGTH = 128;

/** Issuer name for TOTP codes. */
export const TOTP_ISSUER = 'Bastion';

/** Cookie name for session ID. */
export const SESSION_COOKIE_NAME = 'bastion_sid';

/** HTTP header name for CSRF tokens. */
export const CSRF_HEADER_NAME = 'x-bastion-csrf';

/** Current API version prefix. */
export const API_VERSION = 'v1';

/** TTL in seconds for OAuth state entries stored in Valkey. */
export const OAUTH_STATE_TTL_SECONDS = 600;

/** TTL in seconds for social auth tickets stored in Valkey. */
export const SOCIAL_AUTH_TICKET_TTL_SECONDS = 300;

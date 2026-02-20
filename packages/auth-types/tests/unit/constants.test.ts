import { describe, it, expect } from 'vitest';

import {
  TOKEN_DEFAULTS,
  COOKIE_DEFAULTS,
  MAX_LOGIN_ATTEMPTS,
  LOGIN_LOCKOUT_DURATION_MS,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  TOTP_ISSUER,
  SESSION_COOKIE_NAME,
  CSRF_HEADER_NAME,
  API_VERSION,
  OAUTH_STATE_TTL_SECONDS,
  SOCIAL_AUTH_TICKET_TTL_SECONDS,
} from '../../src/index.js';

describe('Constants', () => {
  describe('TOKEN_DEFAULTS', () => {
    it('should have correct access token defaults', () => {
      expect(TOKEN_DEFAULTS.accessToken.algorithm).toBe('ES256');
      expect(TOKEN_DEFAULTS.accessToken.expiresIn).toBe('15m');
      expect(TOKEN_DEFAULTS.accessToken.audience).toBe('bastion-api');
    });

    it('should have correct refresh token defaults', () => {
      expect(TOKEN_DEFAULTS.refreshToken.length).toBe(64);
      expect(TOKEN_DEFAULTS.refreshToken.expiresIn).toBe('7d');
      expect(TOKEN_DEFAULTS.refreshToken.rotationEnabled).toBe(true);
      expect(TOKEN_DEFAULTS.refreshToken.reuseDetection).toBe(true);
    });

    it('should have correct id token defaults', () => {
      expect(TOKEN_DEFAULTS.idToken.algorithm).toBe('ES256');
      expect(TOKEN_DEFAULTS.idToken.expiresIn).toBe('1h');
    });
  });

  describe('COOKIE_DEFAULTS', () => {
    it('should have secure cookie settings', () => {
      expect(COOKIE_DEFAULTS.httpOnly).toBe(true);
      expect(COOKIE_DEFAULTS.secure).toBe(true);
      expect(COOKIE_DEFAULTS.sameSite).toBe('lax');
      expect(COOKIE_DEFAULTS.path).toBe('/');
      expect(COOKIE_DEFAULTS.maxAge).toBe(86_400);
    });
  });

  describe('Security constants', () => {
    it('should have correct login attempt limits', () => {
      expect(MAX_LOGIN_ATTEMPTS).toBe(5);
      expect(LOGIN_LOCKOUT_DURATION_MS).toBe(900_000);
    });

    it('should have correct password length bounds', () => {
      expect(PASSWORD_MIN_LENGTH).toBe(12);
      expect(PASSWORD_MAX_LENGTH).toBe(128);
    });
  });

  describe('Naming constants', () => {
    it('should have correct values', () => {
      expect(TOTP_ISSUER).toBe('Bastion');
      expect(SESSION_COOKIE_NAME).toBe('bastion_sid');
      expect(CSRF_HEADER_NAME).toBe('x-bastion-csrf');
      expect(API_VERSION).toBe('v1');
    });
  });

  describe('Social auth TTL constants', () => {
    it('should have OAUTH_STATE_TTL_SECONDS of 600', () => {
      expect(OAUTH_STATE_TTL_SECONDS).toBe(600);
    });

    it('should have SOCIAL_AUTH_TICKET_TTL_SECONDS of 300', () => {
      expect(SOCIAL_AUTH_TICKET_TTL_SECONDS).toBe(300);
    });
  });
});

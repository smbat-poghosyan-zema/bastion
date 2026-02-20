import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  createE2EApp,
  TOKEN_RESPONSE,
  REFRESHED_TOKEN_RESPONSE,
  TEST_TENANT_A,
  TEST_USER_ID,
  TEST_REGULAR_USER,
} from './helpers.js';
import { AuthenticationError } from '@bastion/auth-types';

import type { AuthService } from '../../../src/services/auth-service.js';
import type { FastifyInstance } from 'fastify';

function createMockAuthService(): AuthService {
  return {
    signUp: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    signIn: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    refreshTokens: vi.fn().mockResolvedValue({ ...REFRESHED_TOKEN_RESPONSE }),
    revokeToken: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    requestPasswordReset: vi.fn().mockResolvedValue('reset-token-abc'),
    resetPassword: vi.fn().mockResolvedValue(undefined),
    verifyEmail: vi.fn().mockResolvedValue(undefined),
    registerTenant: vi.fn().mockResolvedValue({
      tokens: { accessToken: 'at-jwt', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'rt-raw' },
      tenant: { id: 'tenant-new', name: 'Acme Corp', slug: 'acme-corp', plan: 'free' },
      user: { id: 'user-new', email: 'admin@acme.com', displayName: 'Admin', emailVerified: false },
    }),
  };
}

describe('complete auth journey (e2e integration)', () => {
  let app: FastifyInstance;
  let authService: AuthService;

  beforeEach(async () => {
    authService = createMockAuthService();
    app = await createE2EApp({
      authService,
      authenticatedUser: TEST_REGULAR_USER,
      tenantId: TEST_TENANT_A,
      sessionId: 'session-1',
    });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  // ─── Sign-Up ─────────────────────────────────────────────────────────────

  describe('sign-up → sign-in → refresh → logout journey', () => {
    it('should complete the full authentication lifecycle', async () => {
      // Step 1: Sign up
      const signUpRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: {
          email: 'alice@example.com',
          password: 'Str0ng!Passw0rd#2024',
          displayName: 'Alice Doe',
        },
      });

      expect(signUpRes.statusCode).toBe(201);
      const signUpBody = signUpRes.json();
      expect(signUpBody.accessToken).toBeDefined();
      expect(signUpBody.tokenType).toBe('Bearer');
      expect(signUpBody.expiresIn).toBe(900);
      expect(signUpBody.refreshToken).toBeDefined();
      expect(authService.signUp).toHaveBeenCalledOnce();

      // Step 2: Sign in with same credentials
      const signInRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: {
          email: 'alice@example.com',
          password: 'Str0ng!Passw0rd#2024',
        },
      });

      expect(signInRes.statusCode).toBe(200);
      const signInBody = signInRes.json();
      expect(signInBody.accessToken).toBeDefined();
      expect(signInBody.tokenType).toBe('Bearer');
      expect(authService.signIn).toHaveBeenCalledOnce();

      // Step 3: Refresh the token
      const refreshRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: signInBody.refreshToken },
      });

      expect(refreshRes.statusCode).toBe(200);
      const refreshBody = refreshRes.json();
      expect(refreshBody.accessToken).toBe(REFRESHED_TOKEN_RESPONSE.accessToken);
      expect(refreshBody.refreshToken).toBe(REFRESHED_TOKEN_RESPONSE.refreshToken);
      expect(authService.refreshTokens).toHaveBeenCalledOnce();

      // Step 4: Logout
      const logoutRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        payload: { refreshToken: refreshBody.refreshToken },
      });

      expect(logoutRes.statusCode).toBe(200);
      expect(logoutRes.json().success).toBe(true);
      expect(authService.logout).toHaveBeenCalledWith(
        TEST_USER_ID,
        TEST_TENANT_A,
        'session-1',
        refreshBody.refreshToken,
      );
    });
  });

  // ─── Refresh Token Rotation ──────────────────────────────────────────────

  describe('refresh token rotation', () => {
    it('should issue new tokens when refreshing', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'valid-refresh-token' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.accessToken).not.toBe(TOKEN_RESPONSE.accessToken);
      expect(body.refreshToken).not.toBe('valid-refresh-token');
      expect(authService.refreshTokens).toHaveBeenCalledWith('valid-refresh-token', TEST_TENANT_A);
    });
  });

  // ─── Refresh Token Reuse Detection ──────────────────────────────────────

  describe('refresh token reuse detection', () => {
    it('should reject a reused refresh token', async () => {
      vi.mocked(authService.refreshTokens).mockRejectedValueOnce(
        new AuthenticationError('Invalid refresh token.', 'AUTH_INVALID_REFRESH_TOKEN'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: 'already-used-token' },
      });

      expect(res.statusCode).toBe(401);
      const body = res.json();
      expect(body.error.code).toBe('AUTH_INVALID_REFRESH_TOKEN');
    });
  });

  // ─── Token Revocation ───────────────────────────────────────────────────

  describe('token revocation', () => {
    it('should revoke a refresh token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'some-refresh-token', tokenTypeHint: 'refresh_token' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
      expect(authService.revokeToken).toHaveBeenCalledWith(
        'some-refresh-token',
        'refresh_token',
        TEST_TENANT_A,
      );
    });

    it('should succeed even for an invalid token (RFC 7009)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/revoke',
        payload: { token: 'nonexistent-token' },
      });

      expect(res.statusCode).toBe(200);
    });
  });

  // ─── Password Reset Flow ────────────────────────────────────────────────

  describe('password reset flow', () => {
    it('should request a password reset without revealing user existence', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: { email: 'alice@example.com' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().message).toContain('If the email exists');
    });

    it('should confirm a password reset', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/confirm',
        payload: { token: 'reset-token-abc', newPassword: 'NewStr0ng!P@ss2024' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().message).toContain('reset successfully');
    });

    it('should reject password reset with invalid token', async () => {
      vi.mocked(authService.resetPassword).mockRejectedValueOnce(
        new AuthenticationError('Invalid or expired reset token.', 'AUTH_INVALID_RESET_TOKEN'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/confirm',
        payload: { token: 'bad-token', newPassword: 'NewStr0ng!P@ss2024' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('AUTH_INVALID_RESET_TOKEN');
    });
  });

  // ─── Email Verification ─────────────────────────────────────────────────

  describe('email verification', () => {
    it('should verify an email successfully', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-email',
        payload: { token: 'valid-verification-token' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().message).toContain('verified successfully');
    });

    it('should reject invalid verification token', async () => {
      vi.mocked(authService.verifyEmail).mockRejectedValueOnce(
        new AuthenticationError(
          'Invalid or expired verification token.',
          'AUTH_INVALID_VERIFICATION_TOKEN',
        ),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-email',
        payload: { token: 'expired-token' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('AUTH_INVALID_VERIFICATION_TOKEN');
    });
  });

  // ─── Sign-In Failure Cases ──────────────────────────────────────────────

  describe('sign-in failures', () => {
    it('should return 401 for invalid credentials', async () => {
      vi.mocked(authService.signIn).mockRejectedValueOnce(
        new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'wrong@example.com', password: 'bad-password' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('AUTH_INVALID_CREDENTIALS');
    });

    it('should return 401 for locked account', async () => {
      vi.mocked(authService.signIn).mockRejectedValueOnce(
        new AuthenticationError(
          'Account is temporarily locked due to too many failed attempts.',
          'AUTH_ACCOUNT_LOCKED',
        ),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'locked@example.com', password: 'some-password' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('AUTH_ACCOUNT_LOCKED');
    });
  });

  // ─── Sign-Up Duplicate ──────────────────────────────────────────────────

  describe('duplicate sign-up', () => {
    it('should return 409 when email is already registered', async () => {
      const { ConflictError } = await import('@bastion/auth-types');
      vi.mocked(authService.signUp).mockRejectedValueOnce(
        new ConflictError('Email is already registered.', 'AUTH_EMAIL_EXISTS'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: {
          email: 'existing@example.com',
          password: 'Str0ng!Passw0rd#2024',
          displayName: 'Duplicate User',
        },
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('AUTH_EMAIL_EXISTS');
    });
  });

  // ─── Tenant Required ────────────────────────────────────────────────────

  describe('tenant context requirement', () => {
    it('should return 401 when tenant context is missing', async () => {
      const noTenantApp = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: null,
        sessionId: 'session-1',
      });
      await noTenantApp.ready();

      const res = await noTenantApp.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('AUTH_TENANT_REQUIRED');

      await noTenantApp.close();
    });
  });
});

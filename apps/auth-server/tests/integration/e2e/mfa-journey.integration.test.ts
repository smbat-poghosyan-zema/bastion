import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  createE2EApp,
  TOKEN_RESPONSE,
  TEST_TENANT_A,
  TEST_USER_ID,
  TEST_REGULAR_USER,
} from './helpers.js';
import { AuthenticationError, ConflictError } from '@bastion/auth-types';

import type { MFAServerService } from '../../../src/services/mfa-service.js';
import type { AuthService } from '../../../src/services/auth-service.js';
import type { FastifyInstance } from 'fastify';

function createMockMFAService(): MFAServerService {
  return {
    enrollTOTP: vi.fn().mockResolvedValue({
      secret: 'JBSWY3DPEHPK3PXP',
      uri: 'otpauth://totp/Bastion:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Bastion',
      enrollmentToken: 'enroll-token-123',
    }),
    verifyTOTPEnrollment: vi.fn().mockResolvedValue(undefined),
    disableTOTP: vi.fn().mockResolvedValue(undefined),
    generateBackupCodes: vi.fn().mockResolvedValue({
      codes: [
        'code-1111-aaaa',
        'code-2222-bbbb',
        'code-3333-cccc',
        'code-4444-dddd',
        'code-5555-eeee',
        'code-6666-ffff',
        'code-7777-gggg',
        'code-8888-hhhh',
      ],
    }),
    getStatus: vi.fn().mockResolvedValue({
      totpEnabled: false,
      backupCodesEnabled: false,
      backupCodesRemaining: 0,
    }),
    createChallenge: vi.fn().mockResolvedValue({
      mfaRequired: true,
      mfaChallengeToken: 'challenge-token-xyz',
      availableMethods: ['totp', 'backup_code'],
    }),
    verifyChallenge: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    hasMFAEnabled: vi.fn().mockResolvedValue(false),
  };
}

function createMockAuthService(mfaService: MFAServerService): AuthService {
  return {
    signUp: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    signIn: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    refreshTokens: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    revokeToken: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    requestPasswordReset: vi.fn().mockResolvedValue(null),
    resetPassword: vi.fn().mockResolvedValue(undefined),
    verifyEmail: vi.fn().mockResolvedValue(undefined),
    registerTenant: vi.fn().mockResolvedValue({
      tokens: { accessToken: 'at-jwt', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'rt-raw' },
      tenant: { id: 'tenant-new', name: 'Acme Corp', slug: 'acme-corp', plan: 'free' },
      user: { id: 'user-new', email: 'admin@acme.com', displayName: 'Admin', emailVerified: false },
    }),
  };
}

describe('MFA journey (e2e integration)', () => {
  let app: FastifyInstance;
  let mfaService: MFAServerService;
  let authService: AuthService;

  beforeEach(async () => {
    mfaService = createMockMFAService();
    authService = createMockAuthService(mfaService);
    app = await createE2EApp({
      authService,
      mfaServerService: mfaService,
      authenticatedUser: TEST_REGULAR_USER,
      tenantId: TEST_TENANT_A,
      sessionId: 'session-mfa',
    });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  // ─── TOTP Enrollment Journey ─────────────────────────────────────────────

  describe('TOTP enrollment → verification → sign-in with MFA', () => {
    it('should complete the full TOTP enrollment and sign-in flow', async () => {
      // Step 1: Check initial MFA status — nothing enrolled
      const statusRes = await app.inject({
        method: 'GET',
        url: '/api/v1/mfa/status',
      });

      expect(statusRes.statusCode).toBe(200);
      const statusBody = statusRes.json();
      expect(statusBody.totpEnabled).toBe(false);
      expect(statusBody.backupCodesEnabled).toBe(false);

      // Step 2: Enroll TOTP
      const enrollRes = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/enroll',
        payload: { accountName: 'alice@example.com' },
      });

      expect(enrollRes.statusCode).toBe(200);
      const enrollBody = enrollRes.json();
      expect(enrollBody.secret).toBeDefined();
      expect(enrollBody.uri).toContain('otpauth://totp/');
      expect(enrollBody.enrollmentToken).toBeDefined();
      expect(mfaService.enrollTOTP).toHaveBeenCalledWith(
        TEST_USER_ID,
        TEST_TENANT_A,
        'alice@example.com',
      );

      // Step 3: Verify TOTP enrollment with a valid code
      const verifyEnrollRes = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/verify',
        payload: {
          enrollmentToken: enrollBody.enrollmentToken,
          code: '123456',
        },
      });

      expect(verifyEnrollRes.statusCode).toBe(200);
      expect(verifyEnrollRes.json().message).toContain('verified successfully');
      expect(mfaService.verifyTOTPEnrollment).toHaveBeenCalledWith(
        TEST_USER_ID,
        TEST_TENANT_A,
        enrollBody.enrollmentToken,
        '123456',
      );

      // Step 4: Sign-in now returns MFA challenge instead of tokens
      vi.mocked(authService.signIn).mockResolvedValueOnce({
        mfaRequired: true,
        mfaChallengeToken: 'challenge-token-xyz',
        availableMethods: ['totp', 'backup_code'],
      });

      const signInRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'alice@example.com', password: 'Str0ng!Passw0rd#2024' },
      });

      expect(signInRes.statusCode).toBe(200);
      const signInBody = signInRes.json();
      expect(signInBody.mfaRequired).toBe(true);
      expect(signInBody.mfaChallengeToken).toBeDefined();
      expect(signInBody.availableMethods).toContain('totp');

      // Step 5: Verify MFA challenge with TOTP code
      const verifyRes = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/verify',
        payload: {
          mfaChallengeToken: signInBody.mfaChallengeToken,
          method: 'totp',
          code: '654321',
        },
      });

      expect(verifyRes.statusCode).toBe(200);
      const verifyBody = verifyRes.json();
      expect(verifyBody.accessToken).toBeDefined();
      expect(verifyBody.tokenType).toBe('Bearer');
      expect(mfaService.verifyChallenge).toHaveBeenCalledWith(
        signInBody.mfaChallengeToken,
        'totp',
        '654321',
      );
    });
  });

  // ─── Backup Codes ───────────────────────────────────────────────────────

  describe('backup codes', () => {
    it('should generate backup codes', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/backup-codes',
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.codes).toBeDefined();
      expect(Array.isArray(body.codes)).toBe(true);
      expect(body.codes.length).toBe(8);
      expect(mfaService.generateBackupCodes).toHaveBeenCalledWith(TEST_USER_ID, TEST_TENANT_A);
    });

    it('should allow sign-in with backup code', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/verify',
        payload: {
          mfaChallengeToken: 'challenge-token-xyz',
          method: 'backup_code',
          code: 'code-1111-aaaa',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().accessToken).toBeDefined();
      expect(mfaService.verifyChallenge).toHaveBeenCalledWith(
        'challenge-token-xyz',
        'backup_code',
        'code-1111-aaaa',
      );
    });
  });

  // ─── TOTP Disable ───────────────────────────────────────────────────────

  describe('TOTP disable', () => {
    it('should disable TOTP for the user', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/mfa/totp',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().message).toContain('disabled');
      expect(mfaService.disableTOTP).toHaveBeenCalledWith(TEST_USER_ID, TEST_TENANT_A);
    });

    it('should return 401 when TOTP is not enrolled', async () => {
      vi.mocked(mfaService.disableTOTP).mockRejectedValueOnce(
        new AuthenticationError('TOTP is not enrolled.', 'MFA_TOTP_NOT_ENROLLED'),
      );

      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/mfa/totp',
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('MFA_TOTP_NOT_ENROLLED');
    });
  });

  // ─── TOTP Already Enrolled ──────────────────────────────────────────────

  describe('TOTP already enrolled', () => {
    it('should return 409 when TOTP is already enrolled', async () => {
      vi.mocked(mfaService.enrollTOTP).mockRejectedValueOnce(
        new ConflictError('TOTP is already enrolled.', 'MFA_TOTP_ALREADY_ENROLLED'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/enroll',
        payload: { accountName: 'alice@example.com' },
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('MFA_TOTP_ALREADY_ENROLLED');
    });
  });

  // ─── Invalid TOTP Code ──────────────────────────────────────────────────

  describe('invalid MFA codes', () => {
    it('should reject invalid TOTP code during enrollment verification', async () => {
      vi.mocked(mfaService.verifyTOTPEnrollment).mockRejectedValueOnce(
        new AuthenticationError('Invalid TOTP code.', 'MFA_INVALID_TOTP_CODE'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/verify',
        payload: { enrollmentToken: 'enroll-token-123', code: '000000' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('MFA_INVALID_TOTP_CODE');
    });

    it('should reject invalid MFA challenge token', async () => {
      vi.mocked(mfaService.verifyChallenge).mockRejectedValueOnce(
        new AuthenticationError('Invalid or expired MFA challenge.', 'MFA_INVALID_CHALLENGE'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/verify',
        payload: {
          mfaChallengeToken: 'bad-challenge',
          method: 'totp',
          code: '123456',
        },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('MFA_INVALID_CHALLENGE');
    });

    it('should reject expired MFA challenge', async () => {
      vi.mocked(mfaService.verifyChallenge).mockRejectedValueOnce(
        new AuthenticationError('MFA challenge has expired.', 'MFA_CHALLENGE_EXPIRED'),
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/verify',
        payload: {
          mfaChallengeToken: 'expired-challenge',
          method: 'totp',
          code: '123456',
        },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('MFA_CHALLENGE_EXPIRED');
    });
  });

  // ─── Unauthenticated Access ─────────────────────────────────────────────

  describe('unauthenticated access to MFA endpoints', () => {
    it('should reject unauthenticated requests to protected MFA routes', async () => {
      const noAuthApp = await createE2EApp({
        authService,
        mfaServerService: mfaService,
        authenticatedUser: null,
        tenantId: TEST_TENANT_A,
        sessionId: null,
      });
      await noAuthApp.ready();

      const endpoints = [
        { method: 'GET' as const, url: '/api/v1/mfa/status' },
        { method: 'POST' as const, url: '/api/v1/mfa/totp/enroll' },
        { method: 'POST' as const, url: '/api/v1/mfa/totp/verify' },
        { method: 'DELETE' as const, url: '/api/v1/mfa/totp' },
        { method: 'POST' as const, url: '/api/v1/mfa/backup-codes' },
      ];

      for (const endpoint of endpoints) {
        const res = await noAuthApp.inject({
          method: endpoint.method,
          url: endpoint.url,
          payload:
            endpoint.method !== 'GET' && endpoint.method !== 'DELETE'
              ? { accountName: 'test', enrollmentToken: 'x', code: '000000' }
              : undefined,
        });

        expect(res.statusCode).toBe(401);
        expect(res.json().error.code).toBe('AUTH_REQUIRED');
      }

      await noAuthApp.close();
    });
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { registerErrorHandler } from '../../../src/middleware/error-handler.js';
import { mfaRoutes } from '../../../src/routes/mfa.js';

import type { MFAServerService } from '../../../src/services/mfa-service.js';
import type { FastifyInstance } from 'fastify';

function createMockMFAServerService(): MFAServerService {
  return {
    enrollTOTP: vi.fn().mockResolvedValue({
      secret: 'JBSWY3DPEHPK3PXP',
      uri: 'otpauth://totp/Bastion:user@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Bastion',
      enrollmentToken: 'enroll-token-123',
    }),
    verifyTOTPEnrollment: vi.fn().mockResolvedValue(undefined),
    disableTOTP: vi.fn().mockResolvedValue(undefined),
    generateBackupCodes: vi.fn().mockResolvedValue({
      codes: ['a1b2-c3d4', 'e5f6-g7h8'],
    }),
    getStatus: vi.fn().mockResolvedValue({
      totpEnabled: true,
      backupCodesEnabled: true,
      backupCodesRemaining: 8,
    }),
    createChallenge: vi.fn().mockResolvedValue({
      mfaRequired: true,
      mfaChallengeToken: 'challenge-token-123',
      availableMethods: ['totp', 'backup_code'],
    }),
    verifyChallenge: vi.fn().mockResolvedValue({
      accessToken: 'at-jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'rt-raw',
    }),
    hasMFAEnabled: vi.fn().mockResolvedValue(true),
  };
}

function createTestApp(
  mfaServerService: MFAServerService,
  tenantId: string | null = 'tenant-123',
  authenticated = true,
): FastifyInstance {
  const app = Fastify({ logger: false });

  app.decorateRequest('user', null);
  app.decorateRequest('tenantId', tenantId);
  app.decorateRequest('sessionId', 'session-1');

  if (authenticated) {
    app.addHook('preHandler', async (request) => {
      request.user = { sub: 'user-456', scopes: ['openid'] };
    });
  }

  registerErrorHandler(app);

  return app;
}

describe('mfaRoutes', () => {
  let app: FastifyInstance;
  let mfaServerService: MFAServerService;

  beforeEach(async () => {
    mfaServerService = createMockMFAServerService();
    app = createTestApp(mfaServerService);
    await app.register(mfaRoutes, { mfaServerService });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET /api/v1/mfa/status', () => {
    it('should return 200 with MFA status for authenticated user', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/mfa/status',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.totpEnabled).toBe(true);
      expect(body.backupCodesEnabled).toBe(true);
      expect(body.backupCodesRemaining).toBe(8);
    });

    it('should return 401 when user is not authenticated', async () => {
      const unauthApp = createTestApp(mfaServerService, 'tenant-123', false);
      await unauthApp.register(mfaRoutes, { mfaServerService });
      await unauthApp.ready();

      const response = await unauthApp.inject({
        method: 'GET',
        url: '/api/v1/mfa/status',
      });

      expect(response.statusCode).toBe(401);
      await unauthApp.close();
    });
  });

  describe('POST /api/v1/mfa/totp/enroll', () => {
    it('should return 200 with TOTP enrollment data', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/enroll',
        payload: { accountName: 'user@example.com' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.secret).toBe('JBSWY3DPEHPK3PXP');
      expect(body.uri).toContain('otpauth://');
      expect(body.enrollmentToken).toBe('enroll-token-123');
    });

    it('should return 400 when accountName is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/enroll',
        payload: {},
      });

      expect(response.statusCode).toBe(400);
    });

    it('should return 401 when user is not authenticated', async () => {
      const unauthApp = createTestApp(mfaServerService, 'tenant-123', false);
      await unauthApp.register(mfaRoutes, { mfaServerService });
      await unauthApp.ready();

      const response = await unauthApp.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/enroll',
        payload: { accountName: 'user@example.com' },
      });

      expect(response.statusCode).toBe(401);
      await unauthApp.close();
    });
  });

  describe('POST /api/v1/mfa/totp/verify', () => {
    it('should return 200 on successful TOTP enrollment verification', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/verify',
        payload: { enrollmentToken: 'enroll-token-123', code: '123456' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.message).toContain('verified successfully');
    });

    it('should return 400 when code format is invalid', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/verify',
        payload: { enrollmentToken: 'token', code: 'abc' },
      });

      expect(response.statusCode).toBe(400);
    });

    it('should return 400 when enrollmentToken is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/verify',
        payload: { code: '123456' },
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('DELETE /api/v1/mfa/totp', () => {
    it('should return 200 on successful TOTP disable', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/api/v1/mfa/totp',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.message).toContain('disabled');
    });

    it('should return 401 when user is not authenticated', async () => {
      const unauthApp = createTestApp(mfaServerService, 'tenant-123', false);
      await unauthApp.register(mfaRoutes, { mfaServerService });
      await unauthApp.ready();

      const response = await unauthApp.inject({
        method: 'DELETE',
        url: '/api/v1/mfa/totp',
      });

      expect(response.statusCode).toBe(401);
      await unauthApp.close();
    });
  });

  describe('POST /api/v1/mfa/backup-codes', () => {
    it('should return 200 with backup codes', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/backup-codes',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.codes).toEqual(['a1b2-c3d4', 'e5f6-g7h8']);
    });

    it('should return 401 when user is not authenticated', async () => {
      const unauthApp = createTestApp(mfaServerService, 'tenant-123', false);
      await unauthApp.register(mfaRoutes, { mfaServerService });
      await unauthApp.ready();

      const response = await unauthApp.inject({
        method: 'POST',
        url: '/api/v1/mfa/backup-codes',
      });

      expect(response.statusCode).toBe(401);
      await unauthApp.close();
    });
  });

  describe('POST /api/v1/mfa/verify', () => {
    it('should return 200 with tokens on successful TOTP verification', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/verify',
        payload: {
          mfaChallengeToken: 'challenge-token-123',
          method: 'totp',
          code: '123456',
        },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.accessToken).toBe('at-jwt');
      expect(body.tokenType).toBe('Bearer');
    });

    it('should return 200 with tokens on successful backup code verification', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/verify',
        payload: {
          mfaChallengeToken: 'challenge-token-123',
          method: 'backup_code',
          code: 'a1b2-c3d4',
        },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.accessToken).toBe('at-jwt');
    });

    it('should return 400 when method is invalid', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/verify',
        payload: {
          mfaChallengeToken: 'challenge-token',
          method: 'invalid_method',
          code: '123456',
        },
      });

      expect(response.statusCode).toBe(400);
    });

    it('should return 400 when mfaChallengeToken is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/verify',
        payload: { method: 'totp', code: '123456' },
      });

      expect(response.statusCode).toBe(400);
    });

    it('should return 400 when code is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/verify',
        payload: { mfaChallengeToken: 'token', method: 'totp' },
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('tenant context', () => {
    it('should return 401 when tenant context is missing for TOTP enroll', async () => {
      const noTenantApp = createTestApp(mfaServerService, null);
      await noTenantApp.register(mfaRoutes, { mfaServerService });
      await noTenantApp.ready();

      const response = await noTenantApp.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/enroll',
        payload: { accountName: 'user@example.com' },
      });

      expect(response.statusCode).toBe(401);
      await noTenantApp.close();
    });
  });
});

import { describe, it, expect, beforeEach, vi } from 'vitest';

import {
  createMFAServerService,
  clearAllMFAChallenges,
  clearAllTOTPEnrollments,
  setMFAChallenge,
  setTOTPEnrollment,
} from '../../../src/services/mfa-service.js';

import type { MFAServerService } from '../../../src/services/mfa-service.js';

vi.mock('@bastion/auth-db', () => ({
  findCredentialsByUserAndType: vi.fn(),
  insertCredential: vi.fn(),
  updateCredential: vi.fn(),
  deleteCredential: vi.fn(),
  insertAuditLog: vi.fn(),
}));

const authDb = await import('@bastion/auth-db');
const findCredentialsByUserAndType = vi.mocked(authDb.findCredentialsByUserAndType);
const insertCredential = vi.mocked(authDb.insertCredential);
const updateCredential = vi.mocked(authDb.updateCredential);
const deleteCredential = vi.mocked(authDb.deleteCredential);
const insertAuditLog = vi.mocked(authDb.insertAuditLog);

const TENANT_ID = 'tenant-123';
const USER_ID = 'user-456';

function createMockDeps() {
  return {
    db: {} as never,
    mfaService: {
      generateTOTPSecret: vi.fn().mockReturnValue({
        _tag: 'Ok' as const,
        value: {
          secret: 'JBSWY3DPEHPK3PXP',
          uri: 'otpauth://totp/Bastion:user@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Bastion',
        },
      }),
      verifyTOTP: vi.fn().mockReturnValue({ _tag: 'Ok' as const, value: true }),
      generateRegistrationOptions: vi.fn(),
      verifyRegistration: vi.fn(),
      generateAuthenticationOptions: vi.fn(),
      verifyAuthentication: vi.fn(),
      generateBackupCodes: vi.fn().mockReturnValue({
        _tag: 'Ok' as const,
        value: {
          plaintextCodes: ['a1b2-c3d4', 'e5f6-g7h8'],
          hashedCodes: ['hash1', 'hash2'],
        },
      }),
      verifyBackupCode: vi.fn().mockReturnValue({ _tag: 'Ok' as const, value: 0 }),
    },
    issueTokens: vi.fn().mockResolvedValue({
      accessToken: 'access-token-jwt',
      tokenType: 'Bearer' as const,
      expiresIn: 900,
      refreshToken: 'raw-refresh-token',
    }),
  };
}

describe('MFAServerService', () => {
  let deps: ReturnType<typeof createMockDeps>;
  let mfaServerService: MFAServerService;

  beforeEach(() => {
    vi.clearAllMocks();
    clearAllMFAChallenges();
    clearAllTOTPEnrollments();

    deps = createMockDeps();
    mfaServerService = createMFAServerService(deps);

    insertCredential.mockResolvedValue({} as never);
    updateCredential.mockResolvedValue({} as never);
    deleteCredential.mockResolvedValue({} as never);
    insertAuditLog.mockResolvedValue({} as never);
  });

  describe('enrollTOTP', () => {
    it('should return TOTP secret and enrollment token when user has no existing TOTP', async () => {
      findCredentialsByUserAndType.mockResolvedValue([]);

      const result = await mfaServerService.enrollTOTP(USER_ID, TENANT_ID, 'user@example.com');

      expect(result.secret).toBe('JBSWY3DPEHPK3PXP');
      expect(result.uri).toContain('otpauth://');
      expect(result.enrollmentToken).toBeDefined();
      expect(typeof result.enrollmentToken).toBe('string');
    });

    it('should throw ConflictError when TOTP is already enrolled', async () => {
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'totp' as const,
          data: { secret: 'existing' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);

      await expect(
        mfaServerService.enrollTOTP(USER_ID, TENANT_ID, 'user@example.com'),
      ).rejects.toThrow('TOTP is already enrolled.');
    });

    it('should throw InternalError when secret generation fails', async () => {
      findCredentialsByUserAndType.mockResolvedValue([]);
      deps.mfaService.generateTOTPSecret.mockReturnValue({
        _tag: 'Err' as const,
        error: { message: 'Generation failed' },
      });

      await expect(
        mfaServerService.enrollTOTP(USER_ID, TENANT_ID, 'user@example.com'),
      ).rejects.toBeDefined();
    });
  });

  describe('verifyTOTPEnrollment', () => {
    it('should create TOTP credential when code is valid', async () => {
      setTOTPEnrollment(
        'enroll-token',
        USER_ID,
        TENANT_ID,
        'JBSWY3DPEHPK3PXP',
        Date.now() + 600000,
      );

      await mfaServerService.verifyTOTPEnrollment(USER_ID, TENANT_ID, 'enroll-token', '123456');

      expect(insertCredential).toHaveBeenCalledWith(expect.anything(), {
        userId: USER_ID,
        type: 'totp',
        data: { secret: 'JBSWY3DPEHPK3PXP', verified: true },
      });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw AuthenticationError when enrollment token is invalid', async () => {
      await expect(
        mfaServerService.verifyTOTPEnrollment(USER_ID, TENANT_ID, 'invalid-token', '123456'),
      ).rejects.toThrow('Invalid or expired enrollment token.');
    });

    it('should throw AuthenticationError when enrollment token belongs to different user', async () => {
      setTOTPEnrollment('enroll-token', 'other-user', TENANT_ID, 'secret', Date.now() + 600000);

      await expect(
        mfaServerService.verifyTOTPEnrollment(USER_ID, TENANT_ID, 'enroll-token', '123456'),
      ).rejects.toThrow('Invalid or expired enrollment token.');
    });

    it('should throw AuthenticationError when enrollment token is expired', async () => {
      setTOTPEnrollment('enroll-token', USER_ID, TENANT_ID, 'secret', Date.now() - 1000);

      await expect(
        mfaServerService.verifyTOTPEnrollment(USER_ID, TENANT_ID, 'enroll-token', '123456'),
      ).rejects.toThrow('Enrollment token has expired.');
    });

    it('should throw AuthenticationError when TOTP code is invalid', async () => {
      setTOTPEnrollment('enroll-token', USER_ID, TENANT_ID, 'secret', Date.now() + 600000);
      deps.mfaService.verifyTOTP.mockReturnValue({ _tag: 'Ok' as const, value: false });

      await expect(
        mfaServerService.verifyTOTPEnrollment(USER_ID, TENANT_ID, 'enroll-token', '000000'),
      ).rejects.toThrow('Invalid TOTP code.');
    });

    it('should throw when TOTP verification returns an error result', async () => {
      setTOTPEnrollment('enroll-token', USER_ID, TENANT_ID, 'secret', Date.now() + 600000);
      deps.mfaService.verifyTOTP.mockReturnValue({
        _tag: 'Err' as const,
        error: { message: 'Verify failed' },
      });

      await expect(
        mfaServerService.verifyTOTPEnrollment(USER_ID, TENANT_ID, 'enroll-token', '123456'),
      ).rejects.toBeDefined();
    });

    it('should throw AuthenticationError when tenant does not match', async () => {
      setTOTPEnrollment('enroll-token', USER_ID, 'other-tenant', 'secret', Date.now() + 600000);

      await expect(
        mfaServerService.verifyTOTPEnrollment(USER_ID, TENANT_ID, 'enroll-token', '123456'),
      ).rejects.toThrow('Invalid or expired enrollment token.');
    });
  });

  describe('disableTOTP', () => {
    it('should delete TOTP credential when enrolled', async () => {
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'totp' as const,
          data: { secret: 'secret' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);

      await mfaServerService.disableTOTP(USER_ID, TENANT_ID);

      expect(deleteCredential).toHaveBeenCalledWith(expect.anything(), 'cred-1');
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should throw AuthenticationError when TOTP is not enrolled', async () => {
      findCredentialsByUserAndType.mockResolvedValue([]);

      await expect(mfaServerService.disableTOTP(USER_ID, TENANT_ID)).rejects.toThrow(
        'TOTP is not enrolled.',
      );
    });
  });

  describe('generateBackupCodes', () => {
    it('should return backup codes and store hashes', async () => {
      findCredentialsByUserAndType.mockResolvedValue([]);

      const result = await mfaServerService.generateBackupCodes(USER_ID, TENANT_ID);

      expect(result.codes).toEqual(['a1b2-c3d4', 'e5f6-g7h8']);
      expect(insertCredential).toHaveBeenCalledWith(expect.anything(), {
        userId: USER_ID,
        type: 'backup_codes',
        data: { hashes: ['hash1', 'hash2'], usedIndices: [] },
      });
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should delete existing backup codes before generating new ones', async () => {
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'old-cred',
          userId: USER_ID,
          type: 'backup_codes' as const,
          data: { hashes: ['old'], usedIndices: [] },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);

      await mfaServerService.generateBackupCodes(USER_ID, TENANT_ID);

      expect(deleteCredential).toHaveBeenCalledWith(expect.anything(), 'old-cred');
      expect(insertCredential).toHaveBeenCalled();
    });

    it('should throw when backup code generation fails', async () => {
      findCredentialsByUserAndType.mockResolvedValue([]);
      deps.mfaService.generateBackupCodes.mockReturnValue({
        _tag: 'Err' as const,
        error: { message: 'Generation failed' },
      });

      await expect(mfaServerService.generateBackupCodes(USER_ID, TENANT_ID)).rejects.toBeDefined();
    });
  });

  describe('getStatus', () => {
    it('should return all disabled when no MFA credentials exist', async () => {
      findCredentialsByUserAndType.mockResolvedValue([]);

      const status = await mfaServerService.getStatus(USER_ID);

      expect(status.totpEnabled).toBe(false);
      expect(status.backupCodesEnabled).toBe(false);
      expect(status.backupCodesRemaining).toBe(0);
    });

    it('should return TOTP enabled when TOTP credential exists', async () => {
      findCredentialsByUserAndType.mockImplementation(async (_db, _userId, type) => {
        if (type === 'totp') {
          return [
            {
              id: 'cred-1',
              userId: USER_ID,
              type: 'totp' as const,
              data: { secret: 'secret' },
              createdAt: new Date(),
              lastUsedAt: null,
            },
          ];
        }
        return [];
      });

      const status = await mfaServerService.getStatus(USER_ID);

      expect(status.totpEnabled).toBe(true);
      expect(status.backupCodesEnabled).toBe(false);
    });

    it('should return backup codes info when backup codes exist', async () => {
      findCredentialsByUserAndType.mockImplementation(async (_db, _userId, type) => {
        if (type === 'totp') return [];
        if (type === 'backup_codes') {
          return [
            {
              id: 'cred-2',
              userId: USER_ID,
              type: 'backup_codes' as const,
              data: { hashes: ['h1', 'h2', 'h3'], usedIndices: [1] },
              createdAt: new Date(),
              lastUsedAt: null,
            },
          ];
        }
        return [];
      });

      const status = await mfaServerService.getStatus(USER_ID);

      expect(status.backupCodesEnabled).toBe(true);
      expect(status.backupCodesRemaining).toBe(2);
    });
  });

  describe('createChallenge', () => {
    it('should return MFA challenge with available methods', async () => {
      findCredentialsByUserAndType.mockImplementation(async (_db, _userId, type) => {
        if (type === 'totp') {
          return [
            {
              id: 'cred-1',
              userId: USER_ID,
              type: 'totp' as const,
              data: { secret: 'secret' },
              createdAt: new Date(),
              lastUsedAt: null,
            },
          ];
        }
        if (type === 'backup_codes') {
          return [
            {
              id: 'cred-2',
              userId: USER_ID,
              type: 'backup_codes' as const,
              data: { hashes: ['h1'], usedIndices: [] },
              createdAt: new Date(),
              lastUsedAt: null,
            },
          ];
        }
        return [];
      });

      const result = await mfaServerService.createChallenge(
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(result.mfaRequired).toBe(true);
      expect(result.mfaChallengeToken).toBeDefined();
      expect(result.availableMethods).toContain('totp');
      expect(result.availableMethods).toContain('backup_code');
    });

    it('should not include backup_code when all codes are used', async () => {
      findCredentialsByUserAndType.mockImplementation(async (_db, _userId, type) => {
        if (type === 'totp') {
          return [
            {
              id: 'cred-1',
              userId: USER_ID,
              type: 'totp' as const,
              data: { secret: 'secret' },
              createdAt: new Date(),
              lastUsedAt: null,
            },
          ];
        }
        if (type === 'backup_codes') {
          return [
            {
              id: 'cred-2',
              userId: USER_ID,
              type: 'backup_codes' as const,
              data: { hashes: ['h1'], usedIndices: [0] },
              createdAt: new Date(),
              lastUsedAt: null,
            },
          ];
        }
        return [];
      });

      const result = await mfaServerService.createChallenge(
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
      );

      expect(result.availableMethods).toContain('totp');
      expect(result.availableMethods).not.toContain('backup_code');
    });
  });

  describe('verifyChallenge', () => {
    it('should issue tokens when TOTP code is valid', async () => {
      setMFAChallenge(
        'challenge-token',
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
        Date.now() + 300000,
      );
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'totp' as const,
          data: { secret: 'JBSWY3DPEHPK3PXP' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);

      const result = await mfaServerService.verifyChallenge('challenge-token', 'totp', '123456');

      expect(result.accessToken).toBe('access-token-jwt');
      expect(result.tokenType).toBe('Bearer');
      expect(deps.issueTokens).toHaveBeenCalledWith(
        USER_ID,
        TENANT_ID,
        ['openid', 'profile', 'email'],
        '127.0.0.1',
        'test-agent',
      );
      expect(insertAuditLog).toHaveBeenCalled();
    });

    it('should issue tokens when backup code is valid', async () => {
      setMFAChallenge(
        'challenge-token',
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
        Date.now() + 300000,
      );
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-2',
          userId: USER_ID,
          type: 'backup_codes' as const,
          data: { hashes: ['hash1', 'hash2'], usedIndices: [] },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);

      const result = await mfaServerService.verifyChallenge(
        'challenge-token',
        'backup_code',
        'a1b2-c3d4',
      );

      expect(result.accessToken).toBe('access-token-jwt');
      expect(updateCredential).toHaveBeenCalled();
    });

    it('should throw AuthenticationError when challenge token is invalid', async () => {
      await expect(
        mfaServerService.verifyChallenge('invalid-token', 'totp', '123456'),
      ).rejects.toThrow('Invalid or expired MFA challenge.');
    });

    it('should throw AuthenticationError when challenge token is expired', async () => {
      setMFAChallenge(
        'challenge-token',
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
        Date.now() - 1000,
      );

      await expect(
        mfaServerService.verifyChallenge('challenge-token', 'totp', '123456'),
      ).rejects.toThrow('MFA challenge has expired.');
    });

    it('should throw AuthenticationError when TOTP code is invalid during challenge', async () => {
      setMFAChallenge(
        'challenge-token',
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
        Date.now() + 300000,
      );
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'totp' as const,
          data: { secret: 'secret' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);
      deps.mfaService.verifyTOTP.mockReturnValue({ _tag: 'Ok' as const, value: false });

      await expect(
        mfaServerService.verifyChallenge('challenge-token', 'totp', '000000'),
      ).rejects.toThrow('Invalid TOTP code.');
    });

    it('should throw AuthenticationError when TOTP is not enrolled during challenge', async () => {
      setMFAChallenge(
        'challenge-token',
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
        Date.now() + 300000,
      );
      findCredentialsByUserAndType.mockResolvedValue([]);

      await expect(
        mfaServerService.verifyChallenge('challenge-token', 'totp', '123456'),
      ).rejects.toThrow('TOTP is not enrolled.');
    });

    it('should throw AuthenticationError when no backup codes available during challenge', async () => {
      setMFAChallenge(
        'challenge-token',
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
        Date.now() + 300000,
      );
      findCredentialsByUserAndType.mockResolvedValue([]);

      await expect(
        mfaServerService.verifyChallenge('challenge-token', 'backup_code', 'a1b2-c3d4'),
      ).rejects.toThrow('No backup codes available.');
    });

    it('should throw AuthenticationError when backup code is invalid during challenge', async () => {
      setMFAChallenge(
        'challenge-token',
        USER_ID,
        TENANT_ID,
        '127.0.0.1',
        'test-agent',
        Date.now() + 300000,
      );
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-2',
          userId: USER_ID,
          type: 'backup_codes' as const,
          data: { hashes: ['hash1'], usedIndices: [] },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);
      deps.mfaService.verifyBackupCode.mockReturnValue({
        _tag: 'Err' as const,
        error: { message: 'Invalid backup code' },
      });

      await expect(
        mfaServerService.verifyChallenge('challenge-token', 'backup_code', 'wrong-code'),
      ).rejects.toThrow('Invalid backup code.');
    });
  });

  describe('hasMFAEnabled', () => {
    it('should return true when TOTP is enrolled', async () => {
      findCredentialsByUserAndType.mockResolvedValue([
        {
          id: 'cred-1',
          userId: USER_ID,
          type: 'totp' as const,
          data: { secret: 'secret' },
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ]);

      const result = await mfaServerService.hasMFAEnabled(USER_ID);

      expect(result).toBe(true);
    });

    it('should return false when no MFA credentials exist', async () => {
      findCredentialsByUserAndType.mockResolvedValue([]);

      const result = await mfaServerService.hasMFAEnabled(USER_ID);

      expect(result).toBe(false);
    });
  });
});

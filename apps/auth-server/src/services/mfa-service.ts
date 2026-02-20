import { randomUUID } from 'node:crypto';

import {
  findCredentialsByUserAndType,
  insertCredential,
  updateCredential,
  deleteCredential,
  insertAuditLog,
} from '@bastion/auth-db';
import { AuthenticationError, ConflictError } from '@bastion/auth-types';

import type { MFAService } from '@bastion/auth-core';
import type {
  MFAChallengeResponse,
  MFAStatusResponse,
  TOTPEnrollResponse,
  BackupCodesResponse,
  TokenResponse,
} from '@bastion/auth-types';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** MFA challenge TTL in milliseconds (5 minutes). */
const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000;

/** MFA enrollment token TTL in milliseconds (10 minutes). */
const MFA_ENROLLMENT_TTL_MS = 10 * 60 * 1000;

/** In-memory store for MFA challenges during sign-in. */
interface MFAChallenge {
  readonly userId: string;
  readonly tenantId: string;
  readonly ipAddress: string;
  readonly userAgent: string;
  readonly expiresAt: number;
}

/** In-memory store for TOTP enrollment pending verification. */
interface TOTPEnrollment {
  readonly userId: string;
  readonly tenantId: string;
  readonly secret: string;
  readonly expiresAt: number;
}

// WHY: In-memory tracking for MFA challenges and enrollments. In production these
// would be backed by Valkey, but the service interface remains identical.
const mfaChallenges = new Map<string, MFAChallenge>();
const totpEnrollments = new Map<string, TOTPEnrollment>();

/** Dependencies required by the MFA server service. */
export interface MFAServerServiceDeps {
  readonly db: NodePgDatabase;
  readonly mfaService: MFAService;
  readonly issueTokens: (
    userId: string,
    tenantId: string,
    scopes: ReadonlyArray<string>,
    ipAddress: string,
    userAgent: string,
  ) => Promise<TokenResponse>;
}

/** Public API of the MFA server service. */
export interface MFAServerService {
  /**
   * Initiates TOTP enrollment for an authenticated user.
   *
   * @param userId - The authenticated user's ID
   * @param tenantId - The tenant context
   * @param accountName - The user's account identifier (typically email)
   * @returns TOTP enrollment response with secret, URI, and enrollment token
   * @throws {ConflictError} If TOTP is already enrolled
   * @throws {InternalError} If secret generation fails
   */
  readonly enrollTOTP: (
    userId: string,
    tenantId: string,
    accountName: string,
  ) => Promise<TOTPEnrollResponse>;

  /**
   * Verifies a TOTP code to confirm enrollment.
   *
   * @param userId - The authenticated user's ID
   * @param tenantId - The tenant context
   * @param enrollmentToken - The token from enrollTOTP
   * @param code - The 6-digit TOTP code
   * @throws {AuthenticationError} If the enrollment token is invalid or the code is wrong
   */
  readonly verifyTOTPEnrollment: (
    userId: string,
    tenantId: string,
    enrollmentToken: string,
    code: string,
  ) => Promise<void>;

  /**
   * Disables TOTP for the authenticated user.
   *
   * @param userId - The authenticated user's ID
   * @param tenantId - The tenant context
   * @throws {AuthenticationError} If TOTP is not enrolled
   */
  readonly disableTOTP: (userId: string, tenantId: string) => Promise<void>;

  /**
   * Generates backup codes for the authenticated user.
   *
   * @param userId - The authenticated user's ID
   * @param tenantId - The tenant context
   * @returns The generated backup codes (shown only once)
   * @throws {InternalError} If code generation fails
   */
  readonly generateBackupCodes: (userId: string, tenantId: string) => Promise<BackupCodesResponse>;

  /**
   * Returns the MFA enrollment status for the authenticated user.
   *
   * @param userId - The authenticated user's ID
   * @returns MFA status with enabled methods and backup code count
   */
  readonly getStatus: (userId: string) => Promise<MFAStatusResponse>;

  /**
   * Creates an MFA challenge for a user during sign-in.
   *
   * @param userId - The user's ID
   * @param tenantId - The tenant context
   * @param ipAddress - Client IP address
   * @param userAgent - Client user agent
   * @returns MFA challenge response with token and available methods
   */
  readonly createChallenge: (
    userId: string,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
  ) => Promise<MFAChallengeResponse>;

  /**
   * Verifies an MFA code during sign-in and issues tokens on success.
   *
   * @param mfaChallengeToken - The challenge token from createChallenge
   * @param method - The MFA method ('totp' or 'backup_code')
   * @param code - The verification code
   * @returns Token response on success
   * @throws {AuthenticationError} If the challenge is invalid, expired, or code is wrong
   */
  readonly verifyChallenge: (
    mfaChallengeToken: string,
    method: 'totp' | 'backup_code',
    code: string,
  ) => Promise<TokenResponse>;

  /**
   * Checks if a user has any MFA methods enrolled.
   *
   * @param userId - The user's ID
   * @returns true if the user has at least one MFA method enabled
   */
  readonly hasMFAEnabled: (userId: string) => Promise<boolean>;
}

/**
 * Creates an MFA server service that orchestrates MFA enrollment, verification, and challenge flows.
 *
 * @param deps - Service dependencies
 * @returns An MFAServerService instance
 */
export function createMFAServerService(deps: MFAServerServiceDeps): MFAServerService {
  const { db, mfaService, issueTokens } = deps;

  async function enrollTOTP(
    userId: string,
    tenantId: string,
    accountName: string,
  ): Promise<TOTPEnrollResponse> {
    const existingTotp = await findCredentialsByUserAndType(db, userId, 'totp');
    if (existingTotp.length > 0) {
      throw new ConflictError('TOTP is already enrolled.', 'MFA_TOTP_ALREADY_ENROLLED');
    }

    const secretResult = mfaService.generateTOTPSecret(accountName);
    if (secretResult._tag === 'Err') {
      throw secretResult.error;
    }

    const enrollmentToken = randomUUID();
    totpEnrollments.set(enrollmentToken, {
      userId,
      tenantId,
      secret: secretResult.value.secret,
      expiresAt: Date.now() + MFA_ENROLLMENT_TTL_MS,
    });

    return {
      secret: secretResult.value.secret,
      uri: secretResult.value.uri,
      enrollmentToken,
    };
  }

  async function verifyTOTPEnrollment(
    userId: string,
    tenantId: string,
    enrollmentToken: string,
    code: string,
  ): Promise<void> {
    const enrollment = totpEnrollments.get(enrollmentToken);
    if (
      enrollment === undefined ||
      enrollment.userId !== userId ||
      enrollment.tenantId !== tenantId
    ) {
      throw new AuthenticationError(
        'Invalid or expired enrollment token.',
        'MFA_INVALID_ENROLLMENT_TOKEN',
      );
    }

    if (Date.now() > enrollment.expiresAt) {
      totpEnrollments.delete(enrollmentToken);
      throw new AuthenticationError(
        'Enrollment token has expired.',
        'MFA_ENROLLMENT_TOKEN_EXPIRED',
      );
    }

    const verifyResult = mfaService.verifyTOTP(code, enrollment.secret);
    if (verifyResult._tag === 'Err') {
      throw verifyResult.error;
    }

    if (!verifyResult.value) {
      throw new AuthenticationError('Invalid TOTP code.', 'MFA_INVALID_TOTP_CODE');
    }

    await insertCredential(db, {
      userId,
      type: 'totp',
      data: { secret: enrollment.secret, verified: true },
    });

    totpEnrollments.delete(enrollmentToken);

    await insertAuditLog(db, {
      tenantId,
      userId,
      action: 'mfa.totp_enrolled',
      resource: 'credential',
      outcome: 'success',
      ipAddress: 'unknown',
      userAgent: 'unknown',
      metadata: {},
    });
  }

  async function disableTOTP(userId: string, tenantId: string): Promise<void> {
    const totpCreds = await findCredentialsByUserAndType(db, userId, 'totp');
    const totpCred = totpCreds[0];
    if (totpCred === undefined) {
      throw new AuthenticationError('TOTP is not enrolled.', 'MFA_TOTP_NOT_ENROLLED');
    }

    await deleteCredential(db, totpCred.id);

    await insertAuditLog(db, {
      tenantId,
      userId,
      action: 'mfa.totp_disabled',
      resource: 'credential',
      outcome: 'success',
      ipAddress: 'unknown',
      userAgent: 'unknown',
      metadata: {},
    });
  }

  async function generateBackupCodesOp(
    userId: string,
    tenantId: string,
  ): Promise<BackupCodesResponse> {
    // SECURITY: Remove existing backup codes before generating new ones
    const existingCodes = await findCredentialsByUserAndType(db, userId, 'backup_codes');
    for (const cred of existingCodes) {
      await deleteCredential(db, cred.id);
    }

    const codesResult = mfaService.generateBackupCodes();
    if (codesResult._tag === 'Err') {
      throw codesResult.error;
    }

    await insertCredential(db, {
      userId,
      type: 'backup_codes',
      data: { hashes: codesResult.value.hashedCodes, usedIndices: [] },
    });

    await insertAuditLog(db, {
      tenantId,
      userId,
      action: 'mfa.backup_codes_generated',
      resource: 'credential',
      outcome: 'success',
      ipAddress: 'unknown',
      userAgent: 'unknown',
      metadata: {},
    });

    return { codes: [...codesResult.value.plaintextCodes] };
  }

  async function getStatus(userId: string): Promise<MFAStatusResponse> {
    const totpCreds = await findCredentialsByUserAndType(db, userId, 'totp');
    const backupCreds = await findCredentialsByUserAndType(db, userId, 'backup_codes');

    let backupCodesRemaining = 0;
    if (backupCreds.length > 0) {
      const backupData = backupCreds[0]?.data as
        | { hashes: string[]; usedIndices: number[] }
        | undefined;
      if (backupData !== undefined) {
        backupCodesRemaining = backupData.hashes.length - backupData.usedIndices.length;
      }
    }

    return {
      totpEnabled: totpCreds.length > 0,
      backupCodesEnabled: backupCreds.length > 0,
      backupCodesRemaining,
    };
  }

  async function createChallenge(
    userId: string,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
  ): Promise<MFAChallengeResponse> {
    const challengeToken = randomUUID();
    mfaChallenges.set(challengeToken, {
      userId,
      tenantId,
      ipAddress,
      userAgent,
      expiresAt: Date.now() + MFA_CHALLENGE_TTL_MS,
    });

    const availableMethods = await getAvailableMethods(userId);

    return {
      mfaRequired: true,
      mfaChallengeToken: challengeToken,
      availableMethods,
    };
  }

  async function verifyChallenge(
    mfaChallengeToken: string,
    method: 'totp' | 'backup_code',
    code: string,
  ): Promise<TokenResponse> {
    const challenge = mfaChallenges.get(mfaChallengeToken);
    if (challenge === undefined) {
      throw new AuthenticationError('Invalid or expired MFA challenge.', 'MFA_INVALID_CHALLENGE');
    }

    if (Date.now() > challenge.expiresAt) {
      mfaChallenges.delete(mfaChallengeToken);
      throw new AuthenticationError('MFA challenge has expired.', 'MFA_CHALLENGE_EXPIRED');
    }

    if (method === 'totp') {
      await verifyTOTPCode(challenge.userId, code);
    } else {
      await verifyBackupCodeOp(challenge.userId, code);
    }

    mfaChallenges.delete(mfaChallengeToken);

    await insertAuditLog(db, {
      tenantId: challenge.tenantId,
      userId: challenge.userId,
      action: 'mfa.verified',
      resource: 'session',
      outcome: 'success',
      ipAddress: challenge.ipAddress,
      userAgent: challenge.userAgent,
      metadata: { method },
    });

    return issueTokens(
      challenge.userId,
      challenge.tenantId,
      ['openid', 'profile', 'email'],
      challenge.ipAddress,
      challenge.userAgent,
    );
  }

  async function verifyTOTPCode(userId: string, code: string): Promise<void> {
    const totpCreds = await findCredentialsByUserAndType(db, userId, 'totp');
    const totpCred = totpCreds[0];
    if (totpCred === undefined) {
      throw new AuthenticationError('TOTP is not enrolled.', 'MFA_TOTP_NOT_ENROLLED');
    }

    const credData = totpCred.data as { secret: string };
    const verifyResult = mfaService.verifyTOTP(code, credData.secret);
    if (verifyResult._tag === 'Err') {
      throw verifyResult.error;
    }

    if (!verifyResult.value) {
      throw new AuthenticationError('Invalid TOTP code.', 'MFA_INVALID_TOTP_CODE');
    }

    await updateCredential(db, totpCred.id, { lastUsedAt: new Date() });
  }

  async function verifyBackupCodeOp(userId: string, code: string): Promise<void> {
    const backupCreds = await findCredentialsByUserAndType(db, userId, 'backup_codes');
    const backupCred = backupCreds[0];
    if (backupCred === undefined) {
      throw new AuthenticationError('No backup codes available.', 'MFA_NO_BACKUP_CODES');
    }

    const credData = backupCred.data as { hashes: string[]; usedIndices: number[] };
    const unusedHashes = credData.hashes.filter(
      (_hash, index) => !credData.usedIndices.includes(index),
    );

    const verifyResult = mfaService.verifyBackupCode(code, unusedHashes);
    if (verifyResult._tag === 'Err') {
      throw new AuthenticationError('Invalid backup code.', 'MFA_INVALID_BACKUP_CODE');
    }

    // WHY: Map the unused hash index back to the original hashes index
    const unusedIndex = verifyResult.value;
    let originalIndex = -1;
    let counter = 0;
    for (let i = 0; i < credData.hashes.length; i++) {
      if (!credData.usedIndices.includes(i)) {
        if (counter === unusedIndex) {
          originalIndex = i;
          break;
        }
        counter++;
      }
    }

    const updatedUsedIndices = [...credData.usedIndices, originalIndex];
    await updateCredential(db, backupCred.id, {
      data: { hashes: credData.hashes, usedIndices: updatedUsedIndices },
      lastUsedAt: new Date(),
    });
  }

  async function hasMFAEnabled(userId: string): Promise<boolean> {
    const totpCreds = await findCredentialsByUserAndType(db, userId, 'totp');
    return totpCreds.length > 0;
  }

  async function getAvailableMethods(userId: string): Promise<('totp' | 'backup_code')[]> {
    const methods: ('totp' | 'backup_code')[] = [];

    const totpCreds = await findCredentialsByUserAndType(db, userId, 'totp');
    if (totpCreds.length > 0) {
      methods.push('totp');
    }

    const backupCreds = await findCredentialsByUserAndType(db, userId, 'backup_codes');
    if (backupCreds.length > 0) {
      const credData = backupCreds[0]?.data as
        | { hashes: string[]; usedIndices: number[] }
        | undefined;
      if (credData !== undefined && credData.hashes.length > credData.usedIndices.length) {
        methods.push('backup_code');
      }
    }

    return methods;
  }

  return {
    enrollTOTP,
    verifyTOTPEnrollment,
    disableTOTP,
    generateBackupCodes: generateBackupCodesOp,
    getStatus,
    createChallenge,
    verifyChallenge,
    hasMFAEnabled,
  };
}

/** Clears all MFA challenges (used for testing). */
export function clearAllMFAChallenges(): void {
  mfaChallenges.clear();
}

/** Clears all TOTP enrollments (used for testing). */
export function clearAllTOTPEnrollments(): void {
  totpEnrollments.clear();
}

/**
 * Sets an MFA challenge directly (used for testing).
 *
 * @param token - The challenge token
 * @param userId - The user ID
 * @param tenantId - The tenant ID
 * @param ipAddress - The IP address
 * @param userAgent - The user agent
 * @param expiresAt - Expiration timestamp in milliseconds
 */
export function setMFAChallenge(
  token: string,
  userId: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  expiresAt: number,
): void {
  mfaChallenges.set(token, { userId, tenantId, ipAddress, userAgent, expiresAt });
}

/**
 * Sets a TOTP enrollment directly (used for testing).
 *
 * @param token - The enrollment token
 * @param userId - The user ID
 * @param tenantId - The tenant ID
 * @param secret - The TOTP secret
 * @param expiresAt - Expiration timestamp in milliseconds
 */
export function setTOTPEnrollment(
  token: string,
  userId: string,
  tenantId: string,
  secret: string,
  expiresAt: number,
): void {
  totpEnrollments.set(token, { userId, tenantId, secret, expiresAt });
}

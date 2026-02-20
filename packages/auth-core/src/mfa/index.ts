import { AuthenticationError, InternalError } from '@bastion/auth-types';

import { generateBackupCodes, verifyBackupCode } from './backup-codes.js';
import { generateTOTPSecret, verifyTOTP } from './totp.js';
import {
  generateWebAuthnAuthenticationOptions,
  generateWebAuthnRegistrationOptions,
  verifyWebAuthnAuthentication,
  verifyWebAuthnRegistration,
} from './webauthn.js';

import type { BackupCodesConfig, BackupCodesResult } from './backup-codes.js';
import type { TOTPConfig, TOTPSecret } from './totp.js';
import type {
  AuthenticationOptionsInput,
  RegistrationOptionsInput,
  WebAuthnConfig,
} from './webauthn.js';
import type { Result } from '@bastion/auth-types';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  VerifiedRegistrationResponse,
  VerifiedAuthenticationResponse,
  VerifyRegistrationResponseOpts,
  VerifyAuthenticationResponseOpts,
} from '@simplewebauthn/server';

export type { BackupCodesConfig, BackupCodesResult } from './backup-codes.js';
export type { TOTPConfig, TOTPSecret } from './totp.js';
export type {
  AuthenticationOptionsInput,
  RegistrationOptionsInput,
  StoredCredential,
  WebAuthnConfig,
} from './webauthn.js';
export { generateTOTPSecret, verifyTOTP } from './totp.js';
export { generateBackupCodes, verifyBackupCode } from './backup-codes.js';
export {
  generateWebAuthnRegistrationOptions,
  verifyWebAuthnRegistration,
  generateWebAuthnAuthenticationOptions,
  verifyWebAuthnAuthentication,
} from './webauthn.js';

/** Dependencies required by the MFA service. */
export interface MFAServiceDeps {
  readonly totpConfig?: TOTPConfig;
  readonly webAuthnConfig: WebAuthnConfig;
  readonly backupCodesConfig?: BackupCodesConfig;
}

/** Public API of the MFA service. */
export interface MFAService {
  /**
   * Generates a new TOTP secret for enrollment.
   *
   * @param accountName - The user's account identifier
   * @returns Result containing the TOTP secret and URI
   */
  readonly generateTOTPSecret: (accountName: string) => Result<TOTPSecret, InternalError>;

  /**
   * Verifies a TOTP code against a stored secret.
   *
   * @param token - The 6-digit code from the authenticator app
   * @param secret - The Base32-encoded secret key
   * @returns Result containing true if valid, false otherwise
   */
  readonly verifyTOTP: (token: string, secret: string) => Result<boolean, InternalError>;

  /**
   * Generates WebAuthn registration options.
   *
   * @param input - User and credential information
   * @returns Result containing registration options for the client
   */
  readonly generateRegistrationOptions: (
    input: RegistrationOptionsInput,
  ) => Promise<Result<PublicKeyCredentialCreationOptionsJSON, InternalError>>;

  /**
   * Verifies a WebAuthn registration response.
   *
   * @param opts - Verification options
   * @returns Result containing the verified response
   */
  readonly verifyRegistration: (
    opts: Omit<VerifyRegistrationResponseOpts, 'expectedOrigin' | 'expectedRPID'>,
  ) => Promise<Result<VerifiedRegistrationResponse, InternalError>>;

  /**
   * Generates WebAuthn authentication options.
   *
   * @param input - Allowed credentials
   * @returns Result containing authentication options for the client
   */
  readonly generateAuthenticationOptions: (
    input?: AuthenticationOptionsInput,
  ) => Promise<Result<PublicKeyCredentialRequestOptionsJSON, InternalError>>;

  /**
   * Verifies a WebAuthn authentication response.
   *
   * @param opts - Verification options
   * @returns Result containing the verified response
   */
  readonly verifyAuthentication: (
    opts: Omit<VerifyAuthenticationResponseOpts, 'expectedOrigin' | 'expectedRPID'>,
  ) => Promise<Result<VerifiedAuthenticationResponse, InternalError>>;

  /**
   * Generates a set of backup codes.
   *
   * @returns Result containing plaintext codes and their hashes
   */
  readonly generateBackupCodes: () => Result<BackupCodesResult, InternalError>;

  /**
   * Verifies a backup code against stored hashes.
   *
   * @param code - The plaintext backup code
   * @param storedHashes - Array of unused code hashes
   * @returns Result containing the index of the matched code
   */
  readonly verifyBackupCode: (
    code: string,
    storedHashes: readonly string[],
  ) => Result<number, AuthenticationError>;
}

/**
 * Creates an MFA service with TOTP, WebAuthn, and backup code operations.
 *
 * @param deps - Configuration and dependencies for the service
 * @returns An MFAService instance
 */
export function createMFAService(deps: MFAServiceDeps): MFAService {
  return {
    generateTOTPSecret(accountName: string) {
      return generateTOTPSecret(accountName, deps.totpConfig);
    },

    verifyTOTP(token: string, secret: string) {
      return verifyTOTP(token, secret, deps.totpConfig);
    },

    async generateRegistrationOptions(input: RegistrationOptionsInput) {
      return generateWebAuthnRegistrationOptions(deps.webAuthnConfig, input);
    },

    async verifyRegistration(...args) {
      return verifyWebAuthnRegistration(deps.webAuthnConfig, ...args);
    },

    async generateAuthenticationOptions(input?: AuthenticationOptionsInput) {
      return generateWebAuthnAuthenticationOptions(deps.webAuthnConfig, input);
    },

    async verifyAuthentication(...args) {
      return verifyWebAuthnAuthentication(deps.webAuthnConfig, ...args);
    },

    generateBackupCodes() {
      return generateBackupCodes(deps.backupCodesConfig);
    },

    verifyBackupCode(code: string, storedHashes: readonly string[]) {
      return verifyBackupCode(code, storedHashes);
    },
  };
}

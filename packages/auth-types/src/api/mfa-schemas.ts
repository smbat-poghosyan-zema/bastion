import { z } from 'zod';

/** Schema for TOTP enrollment initiation request. */
export const totpEnrollRequestSchema = z.object({
  /** User's account name (typically email) for authenticator app display. */
  accountName: z.string().min(1).max(255),
});

/** Schema for TOTP enrollment verification (confirm enrollment). */
export const totpVerifyEnrollRequestSchema = z.object({
  /** The 6-digit TOTP code from the authenticator app. */
  code: z.string().regex(/^\d{6}$/, 'Code must be exactly 6 digits'),
  /** The enrollment token received during TOTP enrollment initiation. */
  enrollmentToken: z.string().min(1),
});

/** Schema for MFA verification during sign-in. */
export const mfaVerifyRequestSchema = z.object({
  /** The MFA challenge token received during sign-in. */
  mfaChallengeToken: z.string().min(1),
  /** The MFA method being used for verification. */
  method: z.enum(['totp', 'backup_code']),
  /** The verification code. */
  code: z.string().min(1),
});

/** Schema for TOTP enrollment initiation response. */
export const totpEnrollResponseSchema = z.object({
  /** Base32-encoded TOTP secret. */
  secret: z.string(),
  /** The otpauth:// URI for QR code generation. */
  uri: z.string(),
  /** Temporary enrollment token to confirm enrollment. */
  enrollmentToken: z.string(),
});

/** Schema for MFA status response. */
export const mfaStatusResponseSchema = z.object({
  /** Whether TOTP is enrolled and verified. */
  totpEnabled: z.boolean(),
  /** Whether backup codes have been generated. */
  backupCodesEnabled: z.boolean(),
  /** Number of remaining unused backup codes. */
  backupCodesRemaining: z.number().int().min(0),
});

/** Schema for backup codes generation response. */
export const backupCodesResponseSchema = z.object({
  /** The plaintext backup codes (shown only once). */
  codes: z.array(z.string()),
});

/** Schema for sign-in response that may include MFA challenge. */
export const signInResultSchema = z.union([
  z.object({
    /** Indicates MFA is required to complete sign-in. */
    mfaRequired: z.literal(true),
    /** Token to use when verifying MFA. */
    mfaChallengeToken: z.string(),
    /** Available MFA methods for this user. */
    availableMethods: z.array(z.enum(['totp', 'backup_code'])),
  }),
  z.object({
    accessToken: z.string().min(1),
    tokenType: z.literal('Bearer'),
    expiresIn: z.number().int().positive(),
    refreshToken: z.string().min(1).optional(),
    idToken: z.string().min(1).optional(),
    scope: z.string().optional(),
  }),
]);

/** TOTP enrollment initiation request. */
export type TOTPEnrollRequest = z.infer<typeof totpEnrollRequestSchema>;

/** TOTP enrollment verification request. */
export type TOTPVerifyEnrollRequest = z.infer<typeof totpVerifyEnrollRequestSchema>;

/** MFA verification request during sign-in. */
export type MFAVerifyRequest = z.infer<typeof mfaVerifyRequestSchema>;

/** TOTP enrollment response. */
export type TOTPEnrollResponse = z.infer<typeof totpEnrollResponseSchema>;

/** MFA status response. */
export type MFAStatusResponse = z.infer<typeof mfaStatusResponseSchema>;

/** Backup codes response. */
export type BackupCodesResponse = z.infer<typeof backupCodesResponseSchema>;

/** Sign-in result that may require MFA. */
export type SignInResult = z.infer<typeof signInResultSchema>;

/** MFA challenge response when MFA is required. */
export interface MFAChallengeResponse {
  readonly mfaRequired: true;
  readonly mfaChallengeToken: string;
  readonly availableMethods: readonly ('totp' | 'backup_code')[];
}

import type {
  MFAStatusResponse,
  TOTPEnrollResponse,
  TOTPEnrollRequest,
  TOTPVerifyEnrollRequest,
  MFAVerifyRequest,
  BackupCodesResponse,
  TokenResponse,
} from '@bastion/auth-types';

import { apiClient } from '@/lib/api-client';


const BASE = '/api/v1/mfa';

/** MFA API service for multi-factor authentication management. */
export const mfaApi = {
  /** Get the current MFA enrollment status. */
  getStatus(): Promise<MFAStatusResponse> {
    return apiClient.get<MFAStatusResponse>(`${BASE}/status`);
  },

  /** Begin TOTP enrollment — returns secret, URI, and enrollment token. */
  enrollTOTP(body: TOTPEnrollRequest): Promise<TOTPEnrollResponse> {
    return apiClient.post<TOTPEnrollResponse>(`${BASE}/totp/enroll`, body);
  },

  /** Verify TOTP enrollment with the 6-digit code. */
  verifyTOTPEnrollment(body: TOTPVerifyEnrollRequest): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>(`${BASE}/totp/verify`, body);
  },

  /** Disable TOTP for the current user. */
  disableTOTP(): Promise<{ message: string }> {
    return apiClient.del<{ message: string }>(`${BASE}/totp`);
  },

  /** Generate new backup codes (replaces existing ones). */
  generateBackupCodes(): Promise<BackupCodesResponse> {
    return apiClient.post<BackupCodesResponse>(`${BASE}/backup-codes`);
  },

  /** Verify an MFA challenge during sign-in (public endpoint). */
  verifyMFA(body: MFAVerifyRequest): Promise<TokenResponse> {
    return apiClient.post<TokenResponse>(`${BASE}/verify`, body, { skipAuth: true });
  },
};

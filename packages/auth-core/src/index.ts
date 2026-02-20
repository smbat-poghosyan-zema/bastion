export const AUTH_CORE_VERSION = '0.0.0';

// OAuth / Social Auth
export {
  createSocialProvider,
  createOIDCClient,
  generatePKCECodeVerifier,
  generateOAuthState,
  generateOAuthNonce,
  createOAuthStateManager,
} from './oauth/index.js';
export type {
  SocialProviderConfig,
  SocialProviderClient,
  // Backward-compat aliases
  OIDCClientConfig,
  OIDCClient,
  // Shared types
  OIDCUserInfo,
  AuthorizationUrlParams,
  CodeExchangeResult,
  OAuthStateData,
  StateManagerConfig,
  OAuthStateManager,
} from './oauth/index.js';

// Crypto
export {
  generateId,
  generateSecret,
  generateNumericCode,
  timingSafeCompare,
  createKeyManager,
} from './crypto/index.js';
export type { KeyManager, KeyManagerConfig, StoredKey, SigningAlgorithm } from './crypto/index.js';

// Sessions
export {
  createSessionStore,
  signSessionId,
  parseSignedSessionId,
  getSessionCookieOptions,
} from './sessions/index.js';
export type { SessionStore, SessionStoreConfig, SessionCookieOptions } from './sessions/index.js';

// Passwords
export {
  createPasswordService,
  hashPassword,
  verifyPassword,
  needsRehash,
  isPasswordBreached,
  validatePasswordPolicy,
  DEFAULT_PASSWORD_POLICY,
} from './passwords/index.js';
export type {
  PasswordService,
  PasswordServiceDeps,
  HasherConfig,
  BreachCheckConfig,
  PasswordPolicyConfig,
  PasswordPolicyViolation,
} from './passwords/index.js';

// MFA
export {
  createMFAService,
  generateTOTPSecret,
  verifyTOTP,
  generateBackupCodes,
  verifyBackupCode,
  generateWebAuthnRegistrationOptions,
  verifyWebAuthnRegistration,
  generateWebAuthnAuthenticationOptions,
  verifyWebAuthnAuthentication,
} from './mfa/index.js';
export type {
  MFAService,
  MFAServiceDeps,
  TOTPConfig,
  TOTPSecret,
  BackupCodesConfig,
  BackupCodesResult,
  WebAuthnConfig,
  StoredCredential,
  RegistrationOptionsInput,
  AuthenticationOptionsInput,
} from './mfa/index.js';

// Tokens
export {
  generateES256KeyPair,
  exportPublicJWK,
  buildJWKS,
  serializeKeyPair,
  deserializeKeyPair,
  createAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  createRefreshTokenFamily,
  validateRefreshTokenReuse,
  createDPoPProof,
  verifyDPoPProof,
  createIdToken,
  verifyIdToken,
  computeAtHash,
  createTokenService,
} from './tokens/index.js';
export type {
  ES256KeyPair,
  SerializedKeyPair,
  JWKS,
  AccessTokenClaims,
  VerifiedAccessToken,
  RefreshTokenPair,
  RefreshTokenFamily,
  ReuseValidationResult,
  DPoPProofConfig,
  VerifiedDPoPProof,
  IdTokenClaims,
  VerifiedIdToken,
  TokenServiceConfig,
  TokenService,
} from './tokens/index.js';

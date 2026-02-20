export {
  createSocialProvider,
  createOIDCClient,
  generatePKCECodeVerifier,
  generateOAuthState,
  generateOAuthNonce,
} from './social-provider.js';
export type {
  SocialProviderConfig,
  SocialProviderClient,
  // Backward-compat aliases
  OIDCClientConfig,
  OIDCClient,
  // Shared types used by downstream services
  OIDCUserInfo,
  AuthorizationUrlParams,
  CodeExchangeResult,
} from './social-provider.js';

export { createOAuthStateManager } from './state-manager.js';
export type { OAuthStateData, StateManagerConfig, OAuthStateManager } from './state-manager.js';

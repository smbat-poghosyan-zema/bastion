export { createBastionClient } from './client.js';
export { BastionApiError } from './errors.js';
export { bastionAuthPlugin } from './middleware/fastify-auth.js';
export { bastionAuthMiddleware } from './middleware/express-auth.js';

export type {
  BastionClient,
  BastionClientConfig,
  BastionApiErrorInfo,
  ExpressAuthMiddlewareOptions,
  FastifyAuthPluginOptions,
  GetUserInfoInput,
  LogoutInput,
  RefreshTokensInput,
  RevokeTokenInput,
  SignInInput,
  SignUpInput,
  VerifiedToken,
  VerifyAccessTokenConfig,
} from './types.js';

export type { BastionFastifyPlugin } from './middleware/fastify-auth.js';
export type { BastionExpressRequest, BastionExpressResponse } from './middleware/express-auth.js';

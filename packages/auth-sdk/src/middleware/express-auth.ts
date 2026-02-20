import { createRemoteJWKSet, jwtVerify } from 'jose';

import { BastionApiError } from '../errors.js';

import type { ExpressAuthMiddlewareOptions } from '../types.js';
import type { JWTVerifyGetKey, JWTVerifyResult } from 'jose';

/** Express request with bastionUser property added by the auth middleware. */
export interface BastionExpressRequest {
  headers: Record<string, string | undefined>;
  bastionUser?: JWTVerifyResult['payload'];
}

/** Express response with status and json methods. */
export interface BastionExpressResponse {
  status(code: number): { json(body: unknown): void };
}

/**
 * Creates an Express middleware that verifies Bearer tokens on incoming requests.
 * Attaches the verified token payload to `req.bastionUser` when authentication succeeds.
 *
 * @param options - Middleware configuration with JWKS URL, issuer, and audience
 * @returns An Express middleware function
 *
 * @example
 * ```typescript
 * import express from 'express';
 * import { bastionAuthMiddleware } from '@bastion/auth-sdk/express';
 *
 * const app = express();
 * app.use(bastionAuthMiddleware({
 *   jwksUrl: 'https://auth.example.com/.well-known/jwks.json',
 *   issuer: 'https://auth.example.com',
 *   audience: 'bastion-api',
 * }));
 * ```
 */
export function bastionAuthMiddleware(
  options: ExpressAuthMiddlewareOptions,
): (
  req: BastionExpressRequest,
  res: BastionExpressResponse,
  next: (err?: unknown) => void,
) => void {
  const { jwksUrl, issuer, audience } = options;
  const getKey: JWTVerifyGetKey = options.getKey ?? createRemoteJWKSet(new URL(jwksUrl));

  /**
   * Express middleware that verifies Bearer tokens.
   *
   * @param req - Express request object
   * @param res - Express response object
   * @param next - Express next function
   */
  return function bastionAuth(
    req: BastionExpressRequest,
    res: BastionExpressResponse,
    next: (err?: unknown) => void,
  ): void {
    const authHeader = req.headers['authorization'];
    if (authHeader === undefined || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: {
          code: 'AUTH_MISSING_TOKEN',
          message: 'Missing or invalid Authorization header',
          statusCode: 401,
        },
      });
      return;
    }

    const token = authHeader.slice(7);

    jwtVerify(token, getKey, { issuer, audience })
      .then((result) => {
        req.bastionUser = result.payload;
        next();
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Token verification failed';
        const apiError = new BastionApiError(message, 'AUTH_INVALID_TOKEN', 401);
        res.status(401).json({
          error: {
            code: apiError.code,
            message: apiError.message,
            statusCode: apiError.statusCode,
          },
        });
      });
  };
}

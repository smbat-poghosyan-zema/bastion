import { z } from 'zod';

/** Schema for token endpoint response. */
export const tokenResponseSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().int().positive(),
  refreshToken: z.string().min(1).optional(),
  idToken: z.string().min(1).optional(),
  scope: z.string().optional(),
});

/** Schema for userinfo endpoint response. */
export const userInfoResponseSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
  emailVerified: z.boolean(),
  displayName: z.string(),
  avatarUrl: z.string().url().nullable(),
  tenantId: z.string().uuid(),
});

/** Schema for error responses returned by the API. */
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    statusCode: z.number().int(),
    details: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
    retryAfter: z.number().optional(),
  }),
});

/** Token endpoint response. */
export type TokenResponse = z.infer<typeof tokenResponseSchema>;

/** Userinfo endpoint response. */
export type UserInfoResponse = z.infer<typeof userInfoResponseSchema>;

/** Error response. */
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

import { z } from 'zod';

/** Schema for an authorization code record. */
export const authCodeSchema = z.object({
  id: z.string().uuid(),
  clientId: z.string().uuid(),
  userId: z.string().uuid(),
  redirectUri: z.string().url(),
  scopes: z.array(z.string().min(1)),
  codeChallenge: z.string().min(1),
  codeChallengeMethod: z.enum(['S256', 'plain']),
  expiresAt: z.coerce.date(),
  consumedAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
});

/** Schema for creating a new authorization code. */
export const createAuthCodeSchema = authCodeSchema.omit({
  id: true,
  consumedAt: true,
  createdAt: true,
});

/** Schema for updating an authorization code (consumption). */
export const updateAuthCodeSchema = authCodeSchema.pick({ consumedAt: true });

/** A validated authorization code record. */
export type AuthCode = z.infer<typeof authCodeSchema>;

/** Input for creating a new authorization code. */
export type CreateAuthCode = z.infer<typeof createAuthCodeSchema>;

/** Input for updating an authorization code. */
export type UpdateAuthCode = z.infer<typeof updateAuthCodeSchema>;

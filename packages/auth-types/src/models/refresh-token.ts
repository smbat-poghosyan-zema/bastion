import { z } from 'zod';

/** Schema for a refresh token record. */
export const refreshTokenSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  tenantId: z.string().uuid(),
  clientId: z.string().uuid(),
  familyId: z.string().uuid(),
  tokenHash: z.string().min(1),
  expiresAt: z.coerce.date(),
  rotatedAt: z.coerce.date().nullable(),
  revokedAt: z.coerce.date().nullable(),
  revokeReason: z.enum(['rotation', 'logout', 'reuse_detected', 'admin', 'expired']).nullable(),
  createdAt: z.coerce.date(),
});

/** Schema for creating a new refresh token. */
export const createRefreshTokenSchema = refreshTokenSchema.omit({
  id: true,
  rotatedAt: true,
  revokedAt: true,
  revokeReason: true,
  createdAt: true,
});

/** Schema for updating a refresh token (revocation/rotation). */
export const updateRefreshTokenSchema = refreshTokenSchema
  .pick({ rotatedAt: true, revokedAt: true, revokeReason: true })
  .partial();

/** A validated refresh token record. */
export type RefreshToken = z.infer<typeof refreshTokenSchema>;

/** Input for creating a new refresh token. */
export type CreateRefreshToken = z.infer<typeof createRefreshTokenSchema>;

/** Input for updating a refresh token. */
export type UpdateRefreshToken = z.infer<typeof updateRefreshTokenSchema>;

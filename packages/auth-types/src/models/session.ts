import { z } from 'zod';

/** Schema for a session record. */
export const sessionSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  tenantId: z.string().uuid(),
  ipAddress: z.string().min(1),
  userAgent: z.string().max(1024),
  expiresAt: z.coerce.date(),
  createdAt: z.coerce.date(),
  lastActiveAt: z.coerce.date(),
});

/** Schema for creating a new session. */
export const createSessionSchema = sessionSchema.omit({
  id: true,
  createdAt: true,
  lastActiveAt: true,
});

/** Schema for updating an existing session. */
export const updateSessionSchema = sessionSchema
  .pick({ lastActiveAt: true, expiresAt: true })
  .partial();

/** A validated session record. */
export type Session = z.infer<typeof sessionSchema>;

/** Input for creating a new session. */
export type CreateSession = z.infer<typeof createSessionSchema>;

/** Input for updating an existing session. */
export type UpdateSession = z.infer<typeof updateSessionSchema>;

import { z } from 'zod';

/** Schema for a user record. */
export const userSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  emailVerified: z.boolean(),
  displayName: z.string().min(1).max(255),
  avatarUrl: z.string().url().nullable(),
  status: z.enum(['active', 'inactive', 'suspended', 'deleted']),
  tenantId: z.string().uuid(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

/** Schema for creating a new user. */
export const createUserSchema = userSchema
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    emailVerified: true,
  })
  .extend({
    emailVerified: z.boolean().default(false),
  });

/** Schema for updating an existing user. */
export const updateUserSchema = userSchema
  .omit({ id: true, createdAt: true, updatedAt: true, tenantId: true })
  .partial();

/** A validated user record. */
export type User = z.infer<typeof userSchema>;

/** Input for creating a new user. */
export type CreateUser = z.infer<typeof createUserSchema>;

/** Input for updating an existing user. */
export type UpdateUser = z.infer<typeof updateUserSchema>;

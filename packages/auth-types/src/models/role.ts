import { z } from 'zod';

/** Schema for a role record. */
export const roleSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  name: z.string().min(1).max(255),
  description: z.string().max(1024).default(''),
  isSystem: z.boolean().default(false),
  createdAt: z.coerce.date(),
});

/** Schema for creating a new role. */
export const createRoleSchema = roleSchema.omit({
  id: true,
  createdAt: true,
});

/** Schema for updating a role. */
export const updateRoleSchema = roleSchema.pick({ name: true, description: true }).partial();

/** A validated role record. */
export type Role = z.infer<typeof roleSchema>;

/** Input for creating a new role. */
export type CreateRole = z.infer<typeof createRoleSchema>;

/** Input for updating a role. */
export type UpdateRole = z.infer<typeof updateRoleSchema>;

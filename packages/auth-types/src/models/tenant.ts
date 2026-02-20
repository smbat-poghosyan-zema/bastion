import { z } from 'zod';

/** Schema for tenant settings including feature flags. */
export const tenantSettingsSchema = z.object({
  features: z.record(z.string(), z.boolean()).default({}),
});

/** Schema for a tenant record. */
export const tenantSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(255),
  slug: z
    .string()
    .min(1)
    .max(63)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  plan: z.enum(['free', 'starter', 'pro', 'enterprise']),
  settings: tenantSettingsSchema.default({ features: {} }),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

/** Schema for creating a new tenant. */
export const createTenantSchema = tenantSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

/** Schema for updating an existing tenant. */
export const updateTenantSchema = tenantSchema
  .omit({ id: true, createdAt: true, updatedAt: true })
  .partial();

/** A validated tenant record. */
export type Tenant = z.infer<typeof tenantSchema>;

/** Input for creating a new tenant. */
export type CreateTenant = z.infer<typeof createTenantSchema>;

/** Input for updating an existing tenant. */
export type UpdateTenant = z.infer<typeof updateTenantSchema>;

import { z } from 'zod';

/** Schema for client application settings. */
export const clientAppSettingsSchema = z.object({
  refreshTokenEnabled: z.boolean().default(true),
  refreshTokenTTL: z.number().int().positive().default(604_800),
  accessTokenTTL: z.number().int().positive().default(900),
  dpopRequired: z.boolean().default(false),
  mfaRequired: z.boolean().default(false),
  allowedGrantTypes: z
    .array(z.enum(['authorization_code', 'refresh_token', 'client_credentials']))
    .default(['authorization_code', 'refresh_token']),
});

/** Schema for a client application record. */
export const clientAppSchema = z.object({
  id: z.string().uuid(),
  clientSecret: z.string().min(1).optional(),
  name: z.string().min(1).max(255),
  type: z.enum(['web', 'spa', 'mobile', 'service']),
  redirectUris: z.array(z.string().url()),
  allowedScopes: z.array(z.string().min(1)),
  tenantId: z.string().uuid(),
  settings: clientAppSettingsSchema,
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

/** Schema for creating a new client application. */
export const createClientAppSchema = clientAppSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

/** Schema for updating a client application. */
export const updateClientAppSchema = clientAppSchema
  .omit({ id: true, createdAt: true, updatedAt: true, tenantId: true })
  .partial();

/** A validated client application record. */
export type ClientApp = z.infer<typeof clientAppSchema>;

/** Input for creating a new client application. */
export type CreateClientApp = z.infer<typeof createClientAppSchema>;

/** Input for updating a client application. */
export type UpdateClientApp = z.infer<typeof updateClientAppSchema>;

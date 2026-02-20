import { z } from 'zod';

/** Supported social authentication providers. */
export const SUPPORTED_SOCIAL_PROVIDERS = ['google'] as const;

/** Schema for a social provider name. */
export const socialProviderSchema = z.enum(SUPPORTED_SOCIAL_PROVIDERS);

/** Schema for a federated identity record linking a user to an external provider. */
export const federatedIdentitySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  tenantId: z.string().uuid(),
  provider: socialProviderSchema,
  providerSubjectId: z.string().min(1).max(255),
  providerEmail: z.string().email().nullable(),
  providerDisplayName: z.string().nullable(),
  providerAvatarUrl: z.string().url().nullable(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  lastUsedAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

/** Schema for creating a new federated identity. */
export const createFederatedIdentitySchema = federatedIdentitySchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  lastUsedAt: true,
});

/** Schema for updating a federated identity. */
export const updateFederatedIdentitySchema = federatedIdentitySchema
  .pick({ providerEmail: true, providerDisplayName: true, providerAvatarUrl: true, metadata: true, lastUsedAt: true })
  .partial();

/** A validated federated identity record. */
export type FederatedIdentity = z.infer<typeof federatedIdentitySchema>;

/** Input for creating a new federated identity. */
export type CreateFederatedIdentity = z.infer<typeof createFederatedIdentitySchema>;

/** Input for updating a federated identity. */
export type UpdateFederatedIdentity = z.infer<typeof updateFederatedIdentitySchema>;

/** A supported social authentication provider name. */
export type SocialProvider = z.infer<typeof socialProviderSchema>;

import { z } from 'zod';

/** Schema for a user credential record. */
export const credentialSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  type: z.enum(['password', 'webauthn', 'totp', 'backup_codes']),
  data: z.record(z.string(), z.unknown()),
  createdAt: z.coerce.date(),
  lastUsedAt: z.coerce.date().nullable(),
});

/** Schema for creating a new credential. */
export const createCredentialSchema = credentialSchema.omit({
  id: true,
  createdAt: true,
  lastUsedAt: true,
});

/** Schema for updating a credential. */
export const updateCredentialSchema = credentialSchema
  .pick({ data: true, lastUsedAt: true })
  .partial();

/** A validated credential record. */
export type Credential = z.infer<typeof credentialSchema>;

/** Input for creating a new credential. */
export type CreateCredential = z.infer<typeof createCredentialSchema>;

/** Input for updating a credential. */
export type UpdateCredential = z.infer<typeof updateCredentialSchema>;

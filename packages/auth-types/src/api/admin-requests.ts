import { z } from 'zod';

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../constants.js';

/** Schema for admin create-user request body. */
export const adminCreateUserRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
  displayName: z.string().min(1).max(255),
  status: z.enum(['active', 'inactive', 'suspended']).default('active'),
  emailVerified: z.boolean().default(false),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

/** Schema for admin update-user request body. */
export const adminUpdateUserRequestSchema = z.object({
  email: z.string().email().optional(),
  displayName: z.string().min(1).max(255).optional(),
  status: z.enum(['active', 'inactive', 'suspended', 'deleted']).optional(),
  emailVerified: z.boolean().optional(),
  avatarUrl: z.string().url().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** Schema for admin create-tenant request body. */
export const adminCreateTenantRequestSchema = z.object({
  name: z.string().min(1).max(255),
  slug: z
    .string()
    .min(1)
    .max(63)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  plan: z.enum(['free', 'starter', 'pro', 'enterprise']).default('free'),
  settings: z
    .object({ features: z.record(z.string(), z.boolean()).default({}) })
    .default({ features: {} }),
});

/** Schema for admin create-client request body. */
export const adminCreateClientRequestSchema = z.object({
  name: z.string().min(1).max(255),
  type: z.enum(['web', 'spa', 'mobile', 'service']),
  redirectUris: z.array(z.string().url()),
  allowedScopes: z.array(z.string().min(1)),
  settings: z
    .object({
      refreshTokenEnabled: z.boolean().default(true),
      refreshTokenTTL: z.number().int().positive().default(604_800),
      accessTokenTTL: z.number().int().positive().default(900),
      dpopRequired: z.boolean().default(false),
      mfaRequired: z.boolean().default(false),
      allowedGrantTypes: z
        .array(z.enum(['authorization_code', 'refresh_token', 'client_credentials']))
        .default(['authorization_code', 'refresh_token']),
    })
    .optional(),
});

/** Schema for admin update-tenant request body. */
export const adminUpdateTenantRequestSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  plan: z.enum(['free', 'starter', 'pro', 'enterprise']).optional(),
  settings: z
    .object({ features: z.record(z.string(), z.boolean()).default({}) })
    .optional(),
});

/** Schema for admin assign-role request body. */
export const adminAssignRoleRequestSchema = z.object({
  userId: z.string().uuid(),
  roleId: z.string().uuid(),
});

/** Admin create-user request body. */
export type AdminCreateUserRequest = z.infer<typeof adminCreateUserRequestSchema>;

/** Admin update-user request body. */
export type AdminUpdateUserRequest = z.infer<typeof adminUpdateUserRequestSchema>;

/** Admin create-tenant request body. */
export type AdminCreateTenantRequest = z.infer<typeof adminCreateTenantRequestSchema>;

/** Admin create-client request body. */
export type AdminCreateClientRequest = z.infer<typeof adminCreateClientRequestSchema>;

/** Admin update-tenant request body. */
export type AdminUpdateTenantRequest = z.infer<typeof adminUpdateTenantRequestSchema>;

/** Admin assign-role request body. */
export type AdminAssignRoleRequest = z.infer<typeof adminAssignRoleRequestSchema>;

/** Schema for public self-service tenant registration request body. */
export const registerTenantRequestSchema = z.object({
  organizationName: z.string().min(1).max(255),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .min(1)
    .max(63)
    .optional(),
  email: z.string().email(),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
  displayName: z.string().min(1).max(255),
});

/** Public self-service tenant registration request body. */
export type RegisterTenantRequest = z.infer<typeof registerTenantRequestSchema>;

import { z } from 'zod';

const baseAdminEventSchema = z.object({
  id: z.string().uuid(),
  timestamp: z.coerce.date(),
  tenantId: z.string().uuid(),
  actorId: z.string().uuid(),
});

export const userCreatedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.user.created'),
  payload: z.object({ userId: z.string().uuid(), email: z.string().email() }),
});

export const userUpdatedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.user.updated'),
  payload: z.object({ userId: z.string().uuid(), changes: z.record(z.string(), z.unknown()) }),
});

export const userDeletedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.user.deleted'),
  payload: z.object({ userId: z.string().uuid() }),
});

export const tenantCreatedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.tenant.created'),
  payload: z.object({ tenantId: z.string().uuid(), slug: z.string() }),
});

export const tenantUpdatedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.tenant.updated'),
  payload: z.object({ tenantId: z.string().uuid(), changes: z.record(z.string(), z.unknown()) }),
});

export const tenantDeletedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.tenant.deleted'),
  payload: z.object({ tenantId: z.string().uuid() }),
});

export const roleCreatedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.role.created'),
  payload: z.object({ roleId: z.string().uuid(), name: z.string() }),
});

export const roleUpdatedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.role.updated'),
  payload: z.object({ roleId: z.string().uuid(), changes: z.record(z.string(), z.unknown()) }),
});

export const roleDeletedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.role.deleted'),
  payload: z.object({ roleId: z.string().uuid() }),
});

export const clientCreatedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.client.created'),
  payload: z.object({ clientId: z.string().uuid(), name: z.string() }),
});

export const clientUpdatedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.client.updated'),
  payload: z.object({ clientId: z.string().uuid(), changes: z.record(z.string(), z.unknown()) }),
});

export const clientDeletedEventSchema = baseAdminEventSchema.extend({
  type: z.literal('admin.client.deleted'),
  payload: z.object({ clientId: z.string().uuid() }),
});

/** Discriminated union of all admin events. */
export const adminEventSchema = z.discriminatedUnion('type', [
  userCreatedEventSchema,
  userUpdatedEventSchema,
  userDeletedEventSchema,
  tenantCreatedEventSchema,
  tenantUpdatedEventSchema,
  tenantDeletedEventSchema,
  roleCreatedEventSchema,
  roleUpdatedEventSchema,
  roleDeletedEventSchema,
  clientCreatedEventSchema,
  clientUpdatedEventSchema,
  clientDeletedEventSchema,
]);

/** Any admin event. */
export type AdminEvent = z.infer<typeof adminEventSchema>;

export type UserCreatedEvent = z.infer<typeof userCreatedEventSchema>;
export type UserUpdatedEvent = z.infer<typeof userUpdatedEventSchema>;
export type UserDeletedEvent = z.infer<typeof userDeletedEventSchema>;
export type TenantCreatedEvent = z.infer<typeof tenantCreatedEventSchema>;
export type TenantUpdatedEvent = z.infer<typeof tenantUpdatedEventSchema>;
export type TenantDeletedEvent = z.infer<typeof tenantDeletedEventSchema>;
export type RoleCreatedEvent = z.infer<typeof roleCreatedEventSchema>;
export type RoleUpdatedEvent = z.infer<typeof roleUpdatedEventSchema>;
export type RoleDeletedEvent = z.infer<typeof roleDeletedEventSchema>;
export type ClientCreatedEvent = z.infer<typeof clientCreatedEventSchema>;
export type ClientUpdatedEvent = z.infer<typeof clientUpdatedEventSchema>;
export type ClientDeletedEvent = z.infer<typeof clientDeletedEventSchema>;

import { pgEnum, pgTable, uuid, varchar } from 'drizzle-orm/pg-core';

/** PostgreSQL enum for permission actions. */
export const permissionActionEnum = pgEnum('permission_action', [
  'read',
  'write',
  'delete',
  'manage',
]);

/** Permissions table — global permission definitions. */
export const permissions = pgTable('permissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull().unique(),
  description: varchar('description', { length: 1024 }).notNull().default(''),
  resource: varchar('resource', { length: 255 }).notNull(),
  action: permissionActionEnum('action').notNull(),
});

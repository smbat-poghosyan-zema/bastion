import { jsonb, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/** PostgreSQL enum for tenant plan types. */
export const tenantPlanEnum = pgEnum('tenant_plan', ['free', 'starter', 'pro', 'enterprise']);

/** Tenants table — root entity for multi-tenancy. */
export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull(),
  slug: varchar('slug', { length: 63 }).notNull().unique(),
  plan: tenantPlanEnum('plan').notNull().default('free'),
  settings: jsonb('settings').notNull().default({ features: {} }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

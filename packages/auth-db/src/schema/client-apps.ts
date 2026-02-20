import { jsonb, pgEnum, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants.js';

/** PostgreSQL enum for client application types. */
export const clientAppTypeEnum = pgEnum('client_app_type', ['web', 'spa', 'mobile', 'service']);

/** Client applications table — OAuth2 registered clients per tenant. */
export const clientApps = pgTable('client_apps', {
  id: uuid('id').primaryKey().defaultRandom(),
  clientSecret: varchar('client_secret', { length: 512 }),
  name: varchar('name', { length: 255 }).notNull(),
  type: clientAppTypeEnum('type').notNull(),
  redirectUris: text('redirect_uris').array().notNull(),
  allowedScopes: text('allowed_scopes').array().notNull(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  settings: jsonb('settings')
    .notNull()
    .default({
      refreshTokenEnabled: true,
      refreshTokenTTL: 604_800,
      accessTokenTTL: 900,
      dpopRequired: false,
      mfaRequired: false,
      allowedGrantTypes: ['authorization_code', 'refresh_token'],
    }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

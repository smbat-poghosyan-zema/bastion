import { index, jsonb, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants.js';
import { users } from './users.js';

/** PostgreSQL enum for social authentication providers. */
export const socialProviderEnum = pgEnum('social_provider', ['google']);

/** Federated identities table — links users to external identity providers. */
export const federatedIdentities = pgTable(
  'federated_identities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    provider: socialProviderEnum('provider').notNull(),
    providerSubjectId: varchar('provider_subject_id', { length: 255 }).notNull(),
    providerEmail: varchar('provider_email', { length: 255 }),
    providerDisplayName: varchar('provider_display_name', { length: 255 }),
    providerAvatarUrl: varchar('provider_avatar_url', { length: 2048 }),
    metadata: jsonb('metadata').notNull().default({}),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('federated_identities_tenant_provider_subject_idx').on(
      table.tenantId,
      table.provider,
      table.providerSubjectId,
    ),
    index('federated_identities_tenant_email_idx').on(table.tenantId, table.providerEmail),
    index('federated_identities_user_id_idx').on(table.userId),
  ],
);

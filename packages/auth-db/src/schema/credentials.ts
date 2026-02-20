import { jsonb, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './users.js';

/** PostgreSQL enum for credential types. */
export const credentialTypeEnum = pgEnum('credential_type', [
  'password',
  'webauthn',
  'totp',
  'backup_codes',
]);

/** Credentials table — stores hashed passwords, WebAuthn keys, TOTP secrets, etc. */
export const credentials = pgTable('credentials', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: credentialTypeEnum('type').notNull(),
  data: jsonb('data').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
});

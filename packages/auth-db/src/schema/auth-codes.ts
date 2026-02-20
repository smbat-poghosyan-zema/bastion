import { pgEnum, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { clientApps } from './client-apps.js';
import { users } from './users.js';

/** PostgreSQL enum for PKCE code challenge methods. */
export const codeChallengeMethodEnum = pgEnum('code_challenge_method', ['S256', 'plain']);

/** Authorization codes table — short-lived codes for the OAuth2 code flow. */
export const authCodes = pgTable('auth_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  clientId: uuid('client_id')
    .notNull()
    .references(() => clientApps.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  redirectUri: varchar('redirect_uri', { length: 2048 }).notNull(),
  scopes: text('scopes').array().notNull(),
  codeChallenge: varchar('code_challenge', { length: 512 }).notNull(),
  codeChallengeMethod: codeChallengeMethodEnum('code_challenge_method').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

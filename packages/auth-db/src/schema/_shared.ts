import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

import { tenants } from './tenants.js';

/**
 * Reusable column group for created_at / updated_at timestamps.
 * @returns Drizzle column definitions for created_at and updated_at.
 */
export function timestamps() {
  return {
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  } as const;
}

/**
 * Reusable column for a non-nullable foreign key to the tenants table.
 * @returns Drizzle column definition for tenant_id with a foreign key reference.
 */
export function tenantRef() {
  return {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
  } as const;
}

/** Re-export pgTable for convenience. */
export { pgTable };

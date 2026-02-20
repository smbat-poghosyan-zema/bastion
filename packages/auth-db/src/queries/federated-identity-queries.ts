import { and, eq } from 'drizzle-orm';

import { federatedIdentities } from '../schema/federated-identities.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Find a federated identity by provider and subject ID within a tenant.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @param provider - The social provider name.
 * @param providerSubjectId - The provider's unique subject identifier.
 * @returns The federated identity row or `undefined`.
 */
export async function findFederatedIdentityByProviderSubject(
  db: NodePgDatabase,
  tenantId: string,
  provider: string,
  providerSubjectId: string,
) {
  const rows = await db
    .select()
    .from(federatedIdentities)
    .where(
      and(
        eq(federatedIdentities.tenantId, tenantId),
        eq(federatedIdentities.provider, provider as 'google'),
        eq(federatedIdentities.providerSubjectId, providerSubjectId),
      ),
    )
    .limit(1);
  return rows[0];
}

/**
 * Find federated identities by provider email within a tenant.
 * @param db - Drizzle database instance.
 * @param tenantId - The tenant UUID.
 * @param providerEmail - The email from the provider.
 * @returns An array of federated identity rows.
 */
export async function findFederatedIdentitiesByEmail(
  db: NodePgDatabase,
  tenantId: string,
  providerEmail: string,
) {
  return db
    .select()
    .from(federatedIdentities)
    .where(
      and(
        eq(federatedIdentities.tenantId, tenantId),
        eq(federatedIdentities.providerEmail, providerEmail),
      ),
    );
}

/**
 * Find all federated identities for a user.
 * @param db - Drizzle database instance.
 * @param userId - The user UUID.
 * @returns An array of federated identity rows.
 */
export async function findFederatedIdentitiesByUser(db: NodePgDatabase, userId: string) {
  return db
    .select()
    .from(federatedIdentities)
    .where(eq(federatedIdentities.userId, userId));
}

/**
 * Insert a new federated identity.
 * @param db - Drizzle database instance.
 * @param data - Federated identity data to insert.
 * @returns The inserted row.
 */
export async function insertFederatedIdentity(
  db: NodePgDatabase,
  data: typeof federatedIdentities.$inferInsert,
) {
  const rows = await db.insert(federatedIdentities).values(data).returning();
  return rows[0]!;
}

/**
 * Update a federated identity by ID.
 * @param db - Drizzle database instance.
 * @param id - The federated identity UUID.
 * @param data - Partial data to update.
 * @returns The updated row or `undefined`.
 */
export async function updateFederatedIdentity(
  db: NodePgDatabase,
  id: string,
  data: Partial<typeof federatedIdentities.$inferInsert>,
) {
  const rows = await db
    .update(federatedIdentities)
    .set(data)
    .where(eq(federatedIdentities.id, id))
    .returning();
  return rows[0];
}

/**
 * Delete a federated identity by ID.
 * @param db - Drizzle database instance.
 * @param id - The federated identity UUID.
 * @returns The deleted row or `undefined`.
 */
export async function deleteFederatedIdentity(db: NodePgDatabase, id: string) {
  const rows = await db
    .delete(federatedIdentities)
    .where(eq(federatedIdentities.id, id))
    .returning();
  return rows[0];
}

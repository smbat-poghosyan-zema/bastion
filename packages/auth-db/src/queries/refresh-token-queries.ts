import { and, eq, isNull } from 'drizzle-orm';

import { refreshTokens } from '../schema/refresh-tokens.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Find a refresh token by ID.
 * @param db - Drizzle database instance.
 * @param id - The refresh token UUID.
 * @returns The refresh token row or `undefined`.
 */
export async function findRefreshTokenById(db: NodePgDatabase, id: string) {
  const rows = await db.select().from(refreshTokens).where(eq(refreshTokens.id, id)).limit(1);
  return rows[0];
}

/**
 * Find an active (non-revoked) refresh token by its hash.
 * @param db - Drizzle database instance.
 * @param tokenHash - SHA-256 hash of the raw token.
 * @returns The refresh token row or `undefined`.
 */
export async function findRefreshTokenByHash(db: NodePgDatabase, tokenHash: string) {
  const rows = await db
    .select()
    .from(refreshTokens)
    .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)))
    .limit(1);
  return rows[0];
}

/**
 * Insert a new refresh token.
 * @param db - Drizzle database instance.
 * @param data - Refresh token data to insert.
 * @returns The inserted row.
 */
export async function insertRefreshToken(
  db: NodePgDatabase,
  data: typeof refreshTokens.$inferInsert,
) {
  const rows = await db.insert(refreshTokens).values(data).returning();
  return rows[0]!;
}

/**
 * Revoke a single refresh token.
 * @param db - Drizzle database instance.
 * @param id - The refresh token UUID.
 * @param reason - Why the token was revoked.
 * @returns The updated row or `undefined`.
 */
export async function revokeRefreshToken(
  db: NodePgDatabase,
  id: string,
  reason: 'rotation' | 'logout' | 'reuse_detected' | 'admin' | 'expired',
) {
  const rows = await db
    .update(refreshTokens)
    .set({ revokedAt: new Date(), revokeReason: reason })
    .where(eq(refreshTokens.id, id))
    .returning();
  return rows[0];
}

/**
 * Revoke all tokens in a family (reuse detection).
 * @param db - Drizzle database instance.
 * @param familyId - The token family UUID.
 * @param reason - Why the tokens were revoked.
 * @returns The number of revoked tokens.
 */
export async function revokeTokenFamily(
  db: NodePgDatabase,
  familyId: string,
  reason: 'rotation' | 'logout' | 'reuse_detected' | 'admin' | 'expired',
) {
  const rows = await db
    .update(refreshTokens)
    .set({ revokedAt: new Date(), revokeReason: reason })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)))
    .returning();
  return rows.length;
}

/**
 * Revoke all refresh tokens for a user (e.g. password change).
 * @param db - Drizzle database instance.
 * @param userId - The user UUID.
 * @param reason - Why the tokens were revoked.
 * @returns The number of revoked tokens.
 */
export async function revokeAllTokensByUser(
  db: NodePgDatabase,
  userId: string,
  reason: 'rotation' | 'logout' | 'reuse_detected' | 'admin' | 'expired',
) {
  const rows = await db
    .update(refreshTokens)
    .set({ revokedAt: new Date(), revokeReason: reason })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)))
    .returning();
  return rows.length;
}

import type { FastifyInstance } from 'fastify';
import type { JWTPayload } from 'jose';

/**
 * Registers the /api/me route that returns the authenticated user's JWT claims.
 *
 * @param app - Fastify instance with bastionUser decoration
 */
export async function meRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/me', async (request) => {
    const user = (request as unknown as { bastionUser: JWTPayload }).bastionUser;

    return { user };
  });
}

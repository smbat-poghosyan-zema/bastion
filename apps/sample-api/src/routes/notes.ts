import type { FastifyInstance } from 'fastify';
import type { JWTPayload } from 'jose';

/** A note belonging to a user. */
interface Note {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly ownerId: string;
}

/**
 * Registers the /api/notes route that returns mock notes for the authenticated user.
 *
 * @param app - Fastify instance with bastionUser decoration
 */
export async function notesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/notes', async (request) => {
    const user = (request as unknown as { bastionUser: JWTPayload }).bastionUser;
    const sub = user.sub ?? 'unknown';

    const notes: ReadonlyArray<Note> = [
      { id: 'note-1', title: 'First Note', body: 'Hello from Bastion sample API', ownerId: sub },
      { id: 'note-2', title: 'Second Note', body: 'This is a mock note', ownerId: sub },
    ];

    return { notes };
  });
}

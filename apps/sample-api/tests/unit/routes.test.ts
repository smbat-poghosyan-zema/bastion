import Fastify from 'fastify';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { meRoutes } from '../../src/routes/me.js';
import { notesRoutes } from '../../src/routes/notes.js';

import type { FastifyInstance } from 'fastify';
import type { JWTPayload } from 'jose';

const MOCK_USER: JWTPayload = {
  sub: 'user-abc-123',
  iss: 'https://auth.example.com',
  aud: 'bastion-api',
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 3600,
};

/**
 * Creates a Fastify instance with a mock auth decoration that injects the given user payload.
 *
 * @param user - JWT payload to attach to every request
 * @returns Configured Fastify instance
 */
function createAppWithMockAuth(user: JWTPayload): FastifyInstance {
  const app = Fastify({ logger: false });
  app.decorateRequest('bastionUser', undefined);
  app.addHook('onRequest', async (request) => {
    (request as unknown as { bastionUser: JWTPayload }).bastionUser = user;
  });
  return app;
}

describe('GET /api/me', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = createAppWithMockAuth(MOCK_USER);
    await app.register(meRoutes);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it('should return the authenticated user claims', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/me' });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.user.sub).toBe('user-abc-123');
    expect(body.user.iss).toBe('https://auth.example.com');
    expect(body.user.aud).toBe('bastion-api');
  });
});

describe('GET /api/notes', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = createAppWithMockAuth(MOCK_USER);
    await app.register(notesRoutes);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it('should return mock notes with the user sub as ownerId', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/notes' });
    const body = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.notes).toHaveLength(2);
    expect(body.notes[0].ownerId).toBe('user-abc-123');
    expect(body.notes[1].ownerId).toBe('user-abc-123');
  });

  it('should return notes with expected structure', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/notes' });
    const body = response.json();

    expect(body.notes[0]).toEqual({
      id: 'note-1',
      title: 'First Note',
      body: 'Hello from Bastion sample API',
      ownerId: 'user-abc-123',
    });
  });

  it('should use "unknown" as ownerId when sub is missing', async () => {
    const userWithoutSub: JWTPayload = { iss: 'https://auth.example.com', aud: 'bastion-api' };
    const appNoSub = createAppWithMockAuth(userWithoutSub);
    await appNoSub.register(notesRoutes);
    await appNoSub.ready();

    const response = await appNoSub.inject({ method: 'GET', url: '/api/notes' });
    const body = response.json();

    expect(body.notes[0].ownerId).toBe('unknown');
    await appNoSub.close();
  });
});

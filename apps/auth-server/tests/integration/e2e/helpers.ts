import Fastify from 'fastify';

import { registerErrorHandler } from '../../../src/middleware/error-handler.js';
import { bodyLimitPlugin } from '../../../src/middleware/body-limit.js';
import { authRoutes } from '../../../src/routes/auth.js';
import { mfaRoutes } from '../../../src/routes/mfa.js';
import { sessionRoutes } from '../../../src/routes/sessions.js';
import { adminRoutes } from '../../../src/routes/admin.js';
import { healthRoutes } from '../../../src/routes/health.js';
import { createTestConfig } from '../../helpers/config.js';

import type { AuthService } from '../../../src/services/auth-service.js';
import type { MFAServerService } from '../../../src/services/mfa-service.js';
import type { AdminService } from '../../../src/services/admin-service.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type { SessionStore, Session } from '@bastion/auth-core';
import type { Result } from '@bastion/auth-types';
import type { ReadinessCheck } from '../../../src/plugins/readiness.js';
import type { FastifyInstance } from 'fastify';

/** Authenticated user attached to request by the auth plugin. */
interface AuthenticatedUser {
  readonly sub: string;
  readonly scopes: ReadonlyArray<string>;
  readonly tenantId?: string;
}

/** Options for building the integration test app. */
export interface E2EAppOptions {
  readonly authService?: AuthService;
  readonly mfaServerService?: MFAServerService;
  readonly adminService?: AdminService;
  readonly authzClient?: AuthzClient;
  readonly sessionStore?: SessionStore;
  readonly authenticatedUser?: AuthenticatedUser | null;
  readonly tenantId?: string | null;
  readonly sessionId?: string | null;
}

/**
 * Creates a Fastify app wired with all route plugins and mocked middleware for e2e integration tests.
 *
 * @param options - Service mocks and request context overrides
 * @returns Ready Fastify instance
 */
export async function createE2EApp(options: E2EAppOptions = {}): Promise<FastifyInstance> {
  const config = createTestConfig();
  const app = Fastify({ logger: false });
  const readinessChecks: ReadinessCheck[] = [];

  app.decorate('config', config);
  app.decorate('readinessChecks', readinessChecks);
  app.decorate('addReadinessCheck', (check: ReadinessCheck) => {
    readinessChecks.push(check);
  });
  app.decorate('database', null);
  app.decorate('withTenantContext', null);
  app.decorate('valkey', null);
  app.decorate('sessionStore', null);

  app.decorateRequest('user', null);
  app.decorateRequest('tenantId', null);
  app.decorateRequest('sessionId', null);

  app.addHook('preHandler', async (request) => {
    request.user = options.authenticatedUser ?? null;
    request.tenantId = options.tenantId ?? null;
    request.sessionId = options.sessionId ?? null;
  });

  await app.register(bodyLimitPlugin);
  registerErrorHandler(app);

  await app.register(healthRoutes);

  if (options.authService !== undefined) {
    await app.register(authRoutes, { authService: options.authService });
  }

  if (options.mfaServerService !== undefined) {
    await app.register(mfaRoutes, { mfaServerService: options.mfaServerService });
  }

  if (options.sessionStore !== undefined) {
    await app.register(sessionRoutes, { sessionStore: options.sessionStore });
  }

  if (options.adminService !== undefined && options.authzClient !== undefined) {
    await app.register(adminRoutes, {
      adminService: options.adminService,
      authzClient: options.authzClient,
    });
  }

  return app;
}

/** Standard test token response fixture. */
export const TOKEN_RESPONSE = {
  accessToken: 'test-access-token-jwt',
  tokenType: 'Bearer' as const,
  expiresIn: 900,
  refreshToken: 'test-refresh-token-raw',
};

/** Creates a second token response for refresh flows. */
export const REFRESHED_TOKEN_RESPONSE = {
  accessToken: 'refreshed-access-token-jwt',
  tokenType: 'Bearer' as const,
  expiresIn: 900,
  refreshToken: 'refreshed-refresh-token-raw',
};

/** Creates a mock session store backed by an in-memory map. */
export function createMockSessionStore(): SessionStore {
  const sessions = new Map<string, Session>();
  const userSessions = new Map<string, Set<string>>();

  function addToUserIndex(userId: string, tenantId: string, sessionId: string): void {
    const key = `${userId}:${tenantId}`;
    const set = userSessions.get(key) ?? new Set();
    set.add(sessionId);
    userSessions.set(key, set);
  }

  function removeFromUserIndex(userId: string, tenantId: string, sessionId: string): void {
    const key = `${userId}:${tenantId}`;
    userSessions.get(key)?.delete(sessionId);
  }

  return {
    create: vi.fn(async (data) => {
      const session: Session = {
        id: `session-${crypto.randomUUID()}`,
        userId: data.userId,
        tenantId: data.tenantId,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
        expiresAt: data.expiresAt,
        createdAt: new Date(),
        lastActiveAt: new Date(),
      };
      sessions.set(session.id, session);
      addToUserIndex(session.userId, session.tenantId, session.id);
      return { _tag: 'Ok', value: session } as Result<Session, never>;
    }),
    get: vi.fn(async (sessionId: string) => {
      const session = sessions.get(sessionId);
      if (session === undefined) {
        return {
          _tag: 'Err',
          error: {
            name: 'NotFoundError',
            message: 'Session not found.',
            code: 'SESSION_NOT_FOUND',
            statusCode: 404,
            isOperational: true,
          },
        };
      }
      return { _tag: 'Ok', value: session };
    }),
    touch: vi.fn(async (sessionId: string) => {
      const session = sessions.get(sessionId);
      if (session === undefined) {
        return {
          _tag: 'Err',
          error: {
            name: 'NotFoundError',
            message: 'Session not found.',
            code: 'SESSION_NOT_FOUND',
            statusCode: 404,
            isOperational: true,
          },
        };
      }
      const updated = { ...session, lastActiveAt: new Date() };
      sessions.set(sessionId, updated);
      return { _tag: 'Ok', value: updated };
    }),
    destroy: vi.fn(async (sessionId: string) => {
      const session = sessions.get(sessionId);
      if (session === undefined) {
        return {
          _tag: 'Err',
          error: {
            name: 'NotFoundError',
            message: 'Session not found.',
            code: 'SESSION_NOT_FOUND',
            statusCode: 404,
            isOperational: true,
          },
        };
      }
      removeFromUserIndex(session.userId, session.tenantId, sessionId);
      sessions.delete(sessionId);
      return { _tag: 'Ok', value: true as const };
    }),
    destroyAllForUser: vi.fn(async (userId: string, tenantId: string) => {
      const key = `${userId}:${tenantId}`;
      const ids = userSessions.get(key);
      const count = ids?.size ?? 0;
      if (ids !== undefined) {
        for (const id of ids) {
          sessions.delete(id);
        }
        userSessions.delete(key);
      }
      return { _tag: 'Ok', value: count };
    }),
    listForUser: vi.fn(async (userId: string, tenantId: string) => {
      const key = `${userId}:${tenantId}`;
      const ids = userSessions.get(key) ?? new Set<string>();
      const list: Session[] = [];
      for (const id of ids) {
        const s = sessions.get(id);
        if (s !== undefined) {
          list.push(s);
        }
      }
      return { _tag: 'Ok', value: list };
    }),
  };
}

/** Creates a mock AuthzClient that allows everything by default. */
export function createMockAuthzClient(defaultAllow = true): AuthzClient {
  return {
    check: vi.fn().mockResolvedValue(defaultAllow),
    batchCheck: vi.fn().mockResolvedValue([]),
    listObjects: vi.fn().mockResolvedValue([]),
    listRelations: vi.fn().mockResolvedValue([]),
    writeTuple: vi.fn().mockResolvedValue(undefined),
    deleteTuple: vi.fn().mockResolvedValue(undefined),
    writeModel: vi.fn().mockResolvedValue('model-id'),
    initializeStore: vi
      .fn()
      .mockResolvedValue({ storeId: 'store-1', authorizationModelId: 'model-1' }),
  };
}

/** Deterministic tenant and user IDs for tests. */
export const TEST_TENANT_A = 'tenant-aaa-111';
export const TEST_TENANT_B = 'tenant-bbb-222';
export const TEST_USER_ID = 'user-test-001';
export const TEST_ADMIN_USER = { sub: 'admin-001', scopes: ['admin'] };
export const TEST_REGULAR_USER = { sub: TEST_USER_ID, scopes: ['openid', 'profile', 'email'] };

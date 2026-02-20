import type { AppConfig } from '../config/index.js';
import type { AuthenticatedUser } from '../plugins/auth-model.js';
import type { ReadinessCheck } from '../plugins/readiness.js';
import type { SessionStore, TokenService } from '@bastion/auth-core';
import type { Database } from '@bastion/auth-db';
import type { Redis } from 'ioredis';

declare module 'fastify' {
  interface FastifyInstance {
    config: AppConfig;
    database: Database | null;
    withTenantContext:
      | (<T>(tenantId: string, fn: (db: unknown) => Promise<T>) => Promise<T>)
      | null;
    valkey: Redis | null;
    sessionStore: SessionStore | null;
    tokenService: TokenService | null;
    readinessChecks: ReadinessCheck[];
    addReadinessCheck: (check: ReadinessCheck) => void;
  }

  interface FastifyRequest {
    user: AuthenticatedUser | null;
    tenantId: string | null;
    sessionId: string | null;
  }
}

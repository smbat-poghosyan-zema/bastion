import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify from 'fastify';

import { registerErrorHandler } from '../../../src/middleware/error-handler.js';
import { authRoutes } from '../../../src/routes/auth.js';

import type { AuthService } from '../../../src/services/auth-service.js';
import type { FastifyInstance } from 'fastify';

const VALID_PAYLOAD = {
  organizationName: 'Acme Corp',
  email: 'admin@acme.com',
  password: 'StrongP@ss123!',
  displayName: 'Admin User',
};

function createMockAuthService(): AuthService {
  return {
    signIn: vi.fn().mockResolvedValue({
      accessToken: 'at-jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'rt-raw',
    }),
    signUp: vi.fn().mockResolvedValue({
      accessToken: 'at-jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'rt-raw',
    }),
    refreshTokens: vi.fn().mockResolvedValue({
      accessToken: 'new-at-jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      refreshToken: 'new-rt-raw',
    }),
    revokeToken: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    requestPasswordReset: vi.fn().mockResolvedValue('reset-token'),
    resetPassword: vi.fn().mockResolvedValue(undefined),
    verifyEmail: vi.fn().mockResolvedValue(undefined),
    registerTenant: vi.fn().mockResolvedValue({
      tokens: {
        accessToken: 'at-jwt',
        tokenType: 'Bearer',
        expiresIn: 900,
        refreshToken: 'rt-raw',
      },
      tenant: {
        id: 'tenant-new',
        name: 'Acme Corp',
        slug: 'acme-corp',
        plan: 'free',
      },
      user: {
        id: 'user-new',
        email: 'admin@acme.com',
        displayName: 'Admin User',
        emailVerified: false,
      },
    }),
  };
}

describe('POST /api/v1/auth/register-tenant', () => {
  let app: FastifyInstance;
  let authService: AuthService;

  beforeEach(async () => {
    authService = createMockAuthService();
    app = Fastify({ logger: false });
    app.decorateRequest('user', null);
    app.decorateRequest('tenantId', null);
    app.decorateRequest('sessionId', null);
    registerErrorHandler(app);
    await app.register(authRoutes, { authService });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it('should return 201 with tokens, tenant, and user on valid registration', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: VALID_PAYLOAD,
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.tokens.accessToken).toBe('at-jwt');
    expect(body.data.tenant.slug).toBe('acme-corp');
    expect(body.data.user.email).toBe('admin@acme.com');
  });

  it('should call authService.registerTenant with parsed body', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: VALID_PAYLOAD,
    });

    expect(authService.registerTenant).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        displayName: 'Admin User',
      }),
      expect.any(String),
      expect.any(String),
    );
  });

  it('should accept optional slug field', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: { ...VALID_PAYLOAD, slug: 'my-org' },
    });

    expect(authService.registerTenant).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'my-org' }),
      expect.any(String),
      expect.any(String),
    );
  });

  it('should return 400 for invalid email format', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: { ...VALID_PAYLOAD, email: 'not-an-email' },
    });

    expect(response.statusCode).toBe(400);
  });

  it('should return 400 for password too short', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: { ...VALID_PAYLOAD, password: 'short' },
    });

    expect(response.statusCode).toBe(400);
  });

  it('should return 400 for missing organizationName', async () => {
    const { organizationName: _, ...withoutOrg } = VALID_PAYLOAD;
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: withoutOrg,
    });

    expect(response.statusCode).toBe(400);
  });

  it('should return 400 for missing email', async () => {
    const { email: _, ...withoutEmail } = VALID_PAYLOAD;
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: withoutEmail,
    });

    expect(response.statusCode).toBe(400);
  });

  it('should return 400 for missing displayName', async () => {
    const { displayName: _, ...withoutName } = VALID_PAYLOAD;
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: withoutName,
    });

    expect(response.statusCode).toBe(400);
  });

  it('should return 400 for invalid slug format', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: { ...VALID_PAYLOAD, slug: 'INVALID_SLUG!' },
    });

    expect(response.statusCode).toBe(400);
  });

  it('should not require x-tenant-id header', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: VALID_PAYLOAD,
    });

    expect(response.statusCode).toBe(201);
  });

  it('should not require authentication', async () => {
    // WHY: request.user is null (no auth hook) — this should still succeed
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-tenant',
      payload: VALID_PAYLOAD,
    });

    expect(response.statusCode).toBe(201);
  });
});

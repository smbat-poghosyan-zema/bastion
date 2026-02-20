import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  createE2EApp,
  createMockAuthzClient,
  createMockSessionStore,
  TOKEN_RESPONSE,
  TEST_TENANT_A,
  TEST_REGULAR_USER,
  TEST_ADMIN_USER,
} from './helpers.js';
import {
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  InternalError,
  RateLimitError,
  ConflictError,
  ValidationError,
} from '@bastion/auth-types';

import type { AuthService } from '../../../src/services/auth-service.js';
import type { MFAServerService } from '../../../src/services/mfa-service.js';
import type { AdminService } from '../../../src/services/admin-service.js';
import type { FastifyInstance } from 'fastify';

function createMockAuthService(): AuthService {
  return {
    signUp: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    signIn: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    refreshTokens: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    revokeToken: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    requestPasswordReset: vi.fn().mockResolvedValue(null),
    resetPassword: vi.fn().mockResolvedValue(undefined),
    verifyEmail: vi.fn().mockResolvedValue(undefined),
    registerTenant: vi.fn().mockResolvedValue({
      tokens: { accessToken: 'at-jwt', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'rt-raw' },
      tenant: { id: 'tenant-new', name: 'Acme Corp', slug: 'acme-corp', plan: 'free' },
      user: { id: 'user-new', email: 'admin@acme.com', displayName: 'Admin', emailVerified: false },
    }),
  };
}

function createMockMFAService(): MFAServerService {
  return {
    enrollTOTP: vi.fn().mockResolvedValue({ secret: 's', uri: 'u', enrollmentToken: 'e' }),
    verifyTOTPEnrollment: vi.fn().mockResolvedValue(undefined),
    disableTOTP: vi.fn().mockResolvedValue(undefined),
    generateBackupCodes: vi.fn().mockResolvedValue({ codes: ['c1'] }),
    getStatus: vi
      .fn()
      .mockResolvedValue({
        totpEnabled: false,
        backupCodesEnabled: false,
        backupCodesRemaining: 0,
      }),
    createChallenge: vi
      .fn()
      .mockResolvedValue({
        mfaRequired: true,
        mfaChallengeToken: 'ct',
        availableMethods: ['totp'],
      }),
    verifyChallenge: vi.fn().mockResolvedValue({ ...TOKEN_RESPONSE }),
    hasMFAEnabled: vi.fn().mockResolvedValue(false),
  };
}

function createMockAdminService(): AdminService {
  return {
    createUser: vi.fn().mockResolvedValue({}),
    getUser: vi.fn().mockResolvedValue({}),
    updateUser: vi.fn().mockResolvedValue({}),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    listUsers: vi
      .fn()
      .mockResolvedValue({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    createTenant: vi.fn().mockResolvedValue({}),
    getTenant: vi.fn().mockResolvedValue({}),
    deleteTenant: vi.fn().mockResolvedValue(undefined),
    createClient: vi.fn().mockResolvedValue({}),
    getClient: vi.fn().mockResolvedValue({}),
    listClients: vi.fn().mockResolvedValue([]),
    deleteClient: vi.fn().mockResolvedValue(undefined),
    createRole: vi.fn().mockResolvedValue({}),
    getRole: vi.fn().mockResolvedValue({}),
    listRoles: vi.fn().mockResolvedValue([]),
    deleteRole: vi.fn().mockResolvedValue(undefined),
    assignRole: vi.fn().mockResolvedValue(undefined),
    removeRole: vi.fn().mockResolvedValue(undefined),
    listUserRoles: vi.fn().mockResolvedValue([]),
    createPermission: vi.fn().mockResolvedValue({}),
  };
}

describe('error handling (e2e integration)', () => {
  let authService: AuthService;
  let mfaService: MFAServerService;
  let adminService: AdminService;

  beforeEach(() => {
    authService = createMockAuthService();
    mfaService = createMockMFAService();
    adminService = createMockAdminService();
  });

  // ─── 400 Bad Request ────────────────────────────────────────────────────

  describe('400 Bad Request', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = await createE2EApp({
        authService,
        mfaServerService: mfaService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 400 for missing required fields on sign-in', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error).toBeDefined();
      expect(body.error.code).toBe('REQUEST_VALIDATION_FAILED');
    });

    it('should return 400 for invalid email format on sign-up', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: {
          email: 'not-an-email',
          password: 'Str0ng!Passw0rd#2024',
          displayName: 'Test',
        },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('REQUEST_VALIDATION_FAILED');
    });

    it('should return 400 for too-short password on sign-up', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: {
          email: 'valid@example.com',
          password: 'short',
          displayName: 'Test',
        },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('REQUEST_VALIDATION_FAILED');
    });

    it('should return 400 for empty refresh token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: '' },
      });

      expect(res.statusCode).toBe(400);
    });

    it('should return 400 for invalid TOTP code format', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/mfa/totp/verify',
        payload: { enrollmentToken: 'et-1', code: 'abc' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('REQUEST_VALIDATION_FAILED');
    });

    it('should return 400 for missing password reset email', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: {},
      });

      expect(res.statusCode).toBe(400);
    });

    it('should return 400 for missing verification token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-email',
        payload: {},
      });

      expect(res.statusCode).toBe(400);
    });

    it('should include validation details in error response', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 123, password: true },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error.details).toBeDefined();
      expect(Array.isArray(body.error.details)).toBe(true);
      expect(body.error.details.length).toBeGreaterThan(0);
    });
  });

  // ─── 401 Unauthorized ──────────────────────────────────────────────────

  describe('401 Unauthorized', () => {
    it('should return 401 for unauthenticated access to protected routes', async () => {
      const sessionStore = createMockSessionStore();
      const app = await createE2EApp({
        authService,
        sessionStore,
        authenticatedUser: null,
        tenantId: TEST_TENANT_A,
        sessionId: null,
      });
      await app.ready();

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        payload: {},
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('AUTH_REQUIRED');

      await app.close();
    });

    it('should return 401 for invalid credentials', async () => {
      vi.mocked(authService.signIn).mockRejectedValueOnce(
        new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS'),
      );

      const app = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'wrong' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('AUTH_INVALID_CREDENTIALS');

      await app.close();
    });
  });

  // ─── 403 Forbidden ──────────────────────────────────────────────────────

  describe('403 Forbidden', () => {
    it('should return 403 when authorization check fails', async () => {
      const authzClient = createMockAuthzClient(false);
      const app = await createE2EApp({
        adminService,
        authzClient,
        authenticatedUser: TEST_ADMIN_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-admin',
      });
      await app.ready();

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users',
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('AUTHZ_PERMISSION_DENIED');

      await app.close();
    });
  });

  // ─── 404 Not Found ──────────────────────────────────────────────────────

  describe('404 Not Found', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      const authzClient = createMockAuthzClient(true);
      app = await createE2EApp({
        authService,
        adminService,
        authzClient,
        authenticatedUser: TEST_ADMIN_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-admin',
      });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('should return 404 for non-existent user', async () => {
      vi.mocked(adminService.getUser).mockRejectedValueOnce(
        new NotFoundError('User not found.', 'ADMIN_USER_NOT_FOUND'),
      );

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/users/does-not-exist',
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('ADMIN_USER_NOT_FOUND');
    });

    it('should return 404 for non-existent tenant', async () => {
      vi.mocked(adminService.getTenant).mockRejectedValueOnce(
        new NotFoundError('Tenant not found.', 'ADMIN_TENANT_NOT_FOUND'),
      );

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/tenants/nonexistent',
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('ADMIN_TENANT_NOT_FOUND');
    });

    it('should return 404 for non-existent client', async () => {
      vi.mocked(adminService.getClient).mockRejectedValueOnce(
        new NotFoundError('Client application not found.', 'ADMIN_CLIENT_NOT_FOUND'),
      );

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/clients/nonexistent',
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('ADMIN_CLIENT_NOT_FOUND');
    });

    it('should return 404 for unknown API route', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/this-does-not-exist',
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ─── 409 Conflict ───────────────────────────────────────────────────────

  describe('409 Conflict', () => {
    it('should return 409 for duplicate email on sign-up', async () => {
      vi.mocked(authService.signUp).mockRejectedValueOnce(
        new ConflictError('Email is already registered.', 'AUTH_EMAIL_EXISTS'),
      );

      const app = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: {
          email: 'dup@example.com',
          password: 'Str0ng!Passw0rd#2024',
          displayName: 'Dup',
        },
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('AUTH_EMAIL_EXISTS');

      await app.close();
    });
  });

  // ─── 413 Payload Too Large ──────────────────────────────────────────────

  describe('413 Payload Too Large', () => {
    it('should reject oversized request body', async () => {
      const app = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      // WHY: The body-limit plugin caps at 1MB by default.
      // Generate a payload larger than the limit.
      const largePayload = {
        email: 'user@example.com',
        password: 'x'.repeat(2 * 1024 * 1024),
        displayName: 'Large',
      };

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-up',
        payload: largePayload,
      });

      // Fastify returns 413 or 400 depending on body limit plugin configuration
      expect([400, 413]).toContain(res.statusCode);

      await app.close();
    });
  });

  // ─── 429 Rate Limited ───────────────────────────────────────────────────

  describe('429 Rate Limited', () => {
    it('should return 401 with account locked code when rate limited by auth service', async () => {
      vi.mocked(authService.signIn).mockRejectedValueOnce(
        new AuthenticationError(
          'Account is temporarily locked due to too many failed attempts.',
          'AUTH_ACCOUNT_LOCKED',
        ),
      );

      const app = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'wrong' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('AUTH_ACCOUNT_LOCKED');

      await app.close();
    });
  });

  // ─── 500 Internal Server Error ──────────────────────────────────────────

  describe('500 Internal Server Error', () => {
    it('should return 500 and hide details for unexpected errors', async () => {
      vi.mocked(authService.signIn).mockRejectedValueOnce(new Error('Database connection lost'));

      const app = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(res.statusCode).toBe(500);
      const body = res.json();
      expect(body.error.code).toBe('INTERNAL_ERROR');
      expect(body.error.message).toBe('Internal server error.');
      // SECURITY: Must not leak implementation details
      expect(body.error.message).not.toContain('Database');

      await app.close();
    });

    it('should return 500 for InternalError thrown by services', async () => {
      vi.mocked(authService.signIn).mockRejectedValueOnce(
        new InternalError('Token signing failed.', 'AUTH_INTERNAL_ERROR'),
      );

      const app = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'ValidP@ss123!' },
      });

      expect(res.statusCode).toBe(500);

      await app.close();
    });
  });

  // ─── Error Response Structure ───────────────────────────────────────────

  describe('error response structure', () => {
    it('should always include error.code, error.message, and error.requestId', async () => {
      vi.mocked(authService.signIn).mockRejectedValueOnce(
        new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS'),
      );

      const app = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'wrong' },
      });

      const body = res.json();
      expect(body.error).toBeDefined();
      expect(typeof body.error.code).toBe('string');
      expect(typeof body.error.message).toBe('string');
      expect(body.error.requestId).toBeDefined();

      await app.close();
    });

    it('should include x-request-id header on error responses', async () => {
      vi.mocked(authService.signIn).mockRejectedValueOnce(
        new AuthenticationError('Invalid credentials.', 'AUTH_INVALID_CREDENTIALS'),
      );

      const app = await createE2EApp({
        authService,
        authenticatedUser: TEST_REGULAR_USER,
        tenantId: TEST_TENANT_A,
        sessionId: 'session-1',
      });
      await app.ready();

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/sign-in',
        payload: { email: 'user@example.com', password: 'wrong' },
      });

      expect(res.headers['x-request-id']).toBeDefined();

      await app.close();
    });
  });
});

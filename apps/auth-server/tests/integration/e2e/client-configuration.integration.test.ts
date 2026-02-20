import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { createE2EApp, createMockAuthzClient, TEST_TENANT_A, TEST_ADMIN_USER } from './helpers.js';
import { NotFoundError } from '@bastion/auth-types';

import type { AdminService } from '../../../src/services/admin-service.js';
import type { FastifyInstance } from 'fastify';

function createMockAdminService(): AdminService {
  let clients = new Map<string, Record<string, unknown>>();

  const service: AdminService = {
    createClient: vi.fn().mockImplementation(async (request, tenantId, _actorId) => {
      const client = {
        id: `client-${crypto.randomUUID().slice(0, 8)}`,
        name: request.name,
        type: request.type,
        redirectUris: request.redirectUris,
        allowedScopes: request.allowedScopes,
        tenantId,
        settings: request.settings ?? {
          refreshTokenEnabled: true,
          refreshTokenTTL: 604_800,
          accessTokenTTL: 900,
          dpopRequired: false,
          mfaRequired: false,
          allowedGrantTypes: ['authorization_code', 'refresh_token'],
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      clients.set(client.id, client);
      return client;
    }),
    getClient: vi.fn().mockImplementation(async (clientId, tenantId) => {
      const client = clients.get(clientId);
      if (client === undefined || client.tenantId !== tenantId) {
        throw new NotFoundError('Client application not found.', 'ADMIN_CLIENT_NOT_FOUND');
      }
      return client;
    }),
    listClients: vi.fn().mockImplementation(async (tenantId) => {
      return [...clients.values()].filter((c) => c.tenantId === tenantId);
    }),
    deleteClient: vi.fn().mockImplementation(async (clientId, tenantId) => {
      const client = clients.get(clientId);
      if (client === undefined || client.tenantId !== tenantId) {
        throw new NotFoundError('Client application not found.', 'ADMIN_CLIENT_NOT_FOUND');
      }
      clients.delete(clientId);
    }),
    // Stubs for unused methods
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
    createRole: vi.fn().mockResolvedValue({}),
    getRole: vi.fn().mockResolvedValue({}),
    listRoles: vi.fn().mockResolvedValue([]),
    deleteRole: vi.fn().mockResolvedValue(undefined),
    assignRole: vi.fn().mockResolvedValue(undefined),
    removeRole: vi.fn().mockResolvedValue(undefined),
    listUserRoles: vi.fn().mockResolvedValue([]),
    createPermission: vi.fn().mockResolvedValue({}),
  };

  return service;
}

describe('client configuration (e2e integration)', () => {
  let app: FastifyInstance;
  let adminService: AdminService;
  let authzClient: ReturnType<typeof createMockAuthzClient>;

  beforeEach(async () => {
    adminService = createMockAdminService();
    authzClient = createMockAuthzClient(true);
    app = await createE2EApp({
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

  // ─── Client Creation with Settings ──────────────────────────────────────

  describe('client creation with dynamic settings', () => {
    it('should create a web client with default settings', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'My Web App',
          type: 'web',
          redirectUris: ['https://app.example.com/callback'],
          allowedScopes: ['openid', 'profile', 'email'],
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.name).toBe('My Web App');
      expect(body.data.type).toBe('web');
      expect(body.data.settings.refreshTokenEnabled).toBe(true);
      expect(body.data.settings.accessTokenTTL).toBe(900);
      expect(body.data.settings.dpopRequired).toBe(false);
    });

    it('should create a SPA client with custom settings', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'My SPA',
          type: 'spa',
          redirectUris: ['https://spa.example.com/auth/callback'],
          allowedScopes: ['openid', 'profile'],
          settings: {
            refreshTokenEnabled: false,
            refreshTokenTTL: 3600,
            accessTokenTTL: 300,
            dpopRequired: true,
            mfaRequired: true,
            allowedGrantTypes: ['authorization_code'],
          },
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.type).toBe('spa');
      expect(body.data.settings.refreshTokenEnabled).toBe(false);
      expect(body.data.settings.accessTokenTTL).toBe(300);
      expect(body.data.settings.dpopRequired).toBe(true);
      expect(body.data.settings.mfaRequired).toBe(true);
    });

    it('should create a mobile client', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'Mobile App',
          type: 'mobile',
          redirectUris: ['com.example.app://callback'],
          allowedScopes: ['openid', 'profile', 'offline_access'],
          settings: {
            refreshTokenEnabled: true,
            refreshTokenTTL: 2_592_000,
            accessTokenTTL: 900,
            dpopRequired: false,
            mfaRequired: false,
            allowedGrantTypes: ['authorization_code', 'refresh_token'],
          },
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data.type).toBe('mobile');
      expect(res.json().data.settings.refreshTokenTTL).toBe(2_592_000);
    });

    it('should create a service client', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'API Service',
          type: 'service',
          redirectUris: [],
          allowedScopes: ['api:read', 'api:write'],
          settings: {
            refreshTokenEnabled: false,
            refreshTokenTTL: 1,
            accessTokenTTL: 3600,
            dpopRequired: false,
            mfaRequired: false,
            allowedGrantTypes: ['client_credentials'],
          },
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data.type).toBe('service');
      expect(res.json().data.settings.allowedGrantTypes).toContain('client_credentials');
    });
  });

  // ─── Client Lifecycle ───────────────────────────────────────────────────

  describe('client lifecycle (create → read → list → delete)', () => {
    it('should manage the full client lifecycle', async () => {
      // Create
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'Lifecycle Client',
          type: 'web',
          redirectUris: ['https://lifecycle.example.com/cb'],
          allowedScopes: ['openid'],
        },
      });

      expect(createRes.statusCode).toBe(201);
      const clientId = createRes.json().data.id;

      // Read
      const getRes = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/clients/${clientId}`,
      });

      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().data.name).toBe('Lifecycle Client');

      // List
      const listRes = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/clients',
      });

      expect(listRes.statusCode).toBe(200);
      const listedClients = listRes.json().data;
      expect(listedClients.length).toBeGreaterThanOrEqual(1);

      // Delete
      const deleteRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/admin/clients/${clientId}`,
      });

      expect(deleteRes.statusCode).toBe(200);
      expect(deleteRes.json().success).toBe(true);

      // Verify deleted
      const getDeletedRes = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/clients/${clientId}`,
      });

      expect(getDeletedRes.statusCode).toBe(404);
    });
  });

  // ─── Validation ─────────────────────────────────────────────────────────

  describe('client validation', () => {
    it('should reject empty client name', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: '',
          type: 'web',
          redirectUris: ['https://app.example.com/cb'],
          allowedScopes: ['openid'],
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it('should reject invalid client type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'Bad Type',
          type: 'desktop',
          redirectUris: ['https://app.example.com/cb'],
          allowedScopes: ['openid'],
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it('should reject missing redirect URIs', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'No URIs',
          type: 'web',
          allowedScopes: ['openid'],
        },
      });

      expect(res.statusCode).toBe(400);
    });
  });

  // ─── Multiple Redirect URIs ─────────────────────────────────────────────

  describe('multiple redirect URIs', () => {
    it('should accept multiple redirect URIs', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'Multi URI',
          type: 'web',
          redirectUris: [
            'https://app.example.com/callback',
            'https://staging.example.com/callback',
            'https://localhost:3000/callback',
          ],
          allowedScopes: ['openid', 'profile'],
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data.redirectUris).toHaveLength(3);
    });
  });

  // ─── Multiple Scopes ────────────────────────────────────────────────────

  describe('scope configuration', () => {
    it('should accept various scope configurations', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/clients',
        payload: {
          name: 'Scoped Client',
          type: 'web',
          redirectUris: ['https://app.example.com/cb'],
          allowedScopes: ['openid', 'profile', 'email', 'offline_access', 'api:read', 'api:write'],
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data.allowedScopes).toHaveLength(6);
    });
  });
});

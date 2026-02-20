import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerAuthCallbacks } from '@/lib/api-client';
import { clientsApi } from '@/services/clients-api';
import { rolesApi } from '@/services/roles-api';
import { sessionsApi } from '@/services/sessions-api';
import { tenantsApi } from '@/services/tenants-api';
import { usersApi } from '@/services/users-api';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  registerAuthCallbacks({
    getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
    setTokens: vi.fn(),
    onAuthFailure: vi.fn(),
  });
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('clientsApi', () => {
  it('should list clients', async () => {
    const result = await clientsApi.listClients();
    expect(result.data).toBeDefined();
    expect(Array.isArray(result.data)).toBe(true);
  });

  it('should get a single client', async () => {
    const result = await clientsApi.getClient('client-001');
    expect(result.data).toBeDefined();
    expect(result.data.id).toBe('client-001');
  });

  it('should create a client', async () => {
    const result = await clientsApi.createClient({
      name: 'Test',
      type: 'spa',
      redirectUris: ['http://localhost'],
      allowedScopes: ['openid'],
    });
    expect(result.data).toBeDefined();
  });

  it('should delete a client', async () => {
    const result = await clientsApi.deleteClient('client-001');
    expect(result).toEqual({ success: true });
  });
});

describe('rolesApi', () => {
  it('should list roles', async () => {
    const result = await rolesApi.listRoles();
    expect(result.data).toBeDefined();
  });

  it('should get a single role', async () => {
    const result = await rolesApi.getRole('role-001');
    expect(result.data).toBeDefined();
  });

  it('should create a role', async () => {
    const result = await rolesApi.createRole({ name: 'test', description: 'Test role' });
    expect(result.data).toBeDefined();
  });

  it('should delete a role', async () => {
    const result = await rolesApi.deleteRole('role-001');
    expect(result).toEqual({ success: true });
  });

  it('should create a permission', async () => {
    const result = await rolesApi.createPermission({
      name: 'test:read',
      description: 'Read test',
      resource: 'test',
      action: 'read',
    });
    expect(result.data).toBeDefined();
  });
});

describe('sessionsApi', () => {
  it('should list sessions', async () => {
    const result = await sessionsApi.listSessions();
    expect(result.sessions).toBeDefined();
  });

  it('should get a single session', async () => {
    const result = await sessionsApi.getSession('session-001');
    expect(result.session).toBeDefined();
  });

  it('should revoke a session', async () => {
    const result = await sessionsApi.revokeSession('session-001');
    expect(result.success).toBe(true);
  });

  it('should revoke all sessions', async () => {
    const result = await sessionsApi.revokeAllSessions();
    expect(result.destroyed).toBe(2);
  });
});

describe('tenantsApi', () => {
  it('should get a tenant', async () => {
    const result = await tenantsApi.getTenant('tenant-456');
    expect(result.data).toBeDefined();
  });

  it('should create a tenant', async () => {
    const result = await tenantsApi.createTenant({ name: 'Test', slug: 'test', plan: 'free', settings: { features: {} } });
    expect(result.data).toBeDefined();
  });

  it('should update a tenant', async () => {
    const result = await tenantsApi.updateTenant('tenant-456', { name: 'Updated Corp', plan: 'enterprise' });
    expect(result.data).toBeDefined();
    expect(result.data.id).toBe('tenant-456');
    expect(result.data.name).toBe('Updated Corp');
    expect(result.data.plan).toBe('enterprise');
  });

  it('should delete a tenant', async () => {
    const result = await tenantsApi.deleteTenant('tenant-456');
    expect(result).toEqual({ success: true });
  });
});

describe('usersApi', () => {
  it('should list users', async () => {
    const result = await usersApi.listUsers(1, 20);
    expect(result.data).toBeDefined();
  });

  it('should get a single user', async () => {
    const result = await usersApi.getUser('user-001');
    expect(result.data).toBeDefined();
  });

  it('should create a user', async () => {
    const result = await usersApi.createUser({
      email: 'test@test.com',
      displayName: 'Test',
      password: 'password123',
      status: 'active',
      emailVerified: false,
      metadata: {},
    });
    expect(result.data).toBeDefined();
  });

  it('should update a user', async () => {
    const result = await usersApi.updateUser('user-001', { displayName: 'Updated' });
    expect(result.data).toBeDefined();
  });

  it('should delete a user', async () => {
    const result = await usersApi.deleteUser('user-001');
    expect(result).toEqual({ success: true });
  });

  it('should get user roles', async () => {
    const result = await usersApi.getUserRoles('user-001');
    expect(result.data).toBeDefined();
  });

  it('should assign a role', async () => {
    const result = await usersApi.assignRole('user-001', 'role-001');
    expect(result).toEqual({ success: true });
  });

  it('should remove a role', async () => {
    const result = await usersApi.removeRole('user-001', 'role-001');
    expect(result).toEqual({ success: true });
  });
});

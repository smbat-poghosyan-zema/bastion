import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerAuthCallbacks } from '@/lib/api-client';
import { useTenantStore } from '@/stores/tenant-store';
import { server } from '@/tests/mocks/server';


beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useTenantStore.getState().clear();
  localStorage.clear();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

describe('useTenantStore', () => {
  beforeEach(() => {
    // Register auth callbacks so API client has a valid token for authenticated requests
    registerAuthCallbacks({
      getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
      setTokens: vi.fn(),
      onAuthFailure: vi.fn(),
    });
  });

  describe('initial state', () => {
    it('should have null tenant and empty available tenants', () => {
      const state = useTenantStore.getState();
      expect(state.currentTenantId).toBeNull();
      expect(state.currentTenant).toBeNull();
      expect(state.availableTenants).toEqual([]);
      expect(state.isLoading).toBe(false);
      expect(state.isPlatformAdmin).toBe(false);
    });
  });

  describe('fetchAvailableTenants', () => {
    it('should fetch tenants and auto-select the first one', async () => {
      await useTenantStore.getState().fetchAvailableTenants();

      const state = useTenantStore.getState();
      expect(state.availableTenants).toHaveLength(2);
      expect(state.currentTenantId).toBe('tenant-456');
      expect(state.currentTenant).toBeTruthy();
      expect(state.currentTenant?.name).toBe('Acme Corp');
      expect(state.isLoading).toBe(false);
    });

    it('should use persisted tenant ID if it exists in the list', async () => {
      localStorage.setItem('bastion-current-tenant', 'tenant-789');
      // Reset store to pick up localStorage
      useTenantStore.setState({ currentTenantId: 'tenant-789' });

      await useTenantStore.getState().fetchAvailableTenants();

      const state = useTenantStore.getState();
      expect(state.currentTenantId).toBe('tenant-789');
      expect(state.currentTenant?.name).toBe('Beta Inc');
    });

    it('should fall back to first tenant if persisted ID is not in the list', async () => {
      localStorage.setItem('bastion-current-tenant', 'tenant-nonexistent');
      useTenantStore.setState({ currentTenantId: 'tenant-nonexistent' });

      await useTenantStore.getState().fetchAvailableTenants();

      const state = useTenantStore.getState();
      expect(state.currentTenantId).toBe('tenant-456');
      expect(state.currentTenant?.name).toBe('Acme Corp');
    });

    it('should set isLoading during fetch', async () => {
      const fetchPromise = useTenantStore.getState().fetchAvailableTenants();
      expect(useTenantStore.getState().isLoading).toBe(true);

      await fetchPromise;
      expect(useTenantStore.getState().isLoading).toBe(false);
    });

    it('should persist the selected tenant ID to localStorage', async () => {
      await useTenantStore.getState().fetchAvailableTenants();

      expect(localStorage.getItem('bastion-current-tenant')).toBe('tenant-456');
    });
  });

  describe('setCurrentTenant', () => {
    it('should set the current tenant from available tenants', async () => {
      // First fetch available tenants
      await useTenantStore.getState().fetchAvailableTenants();

      // Then switch to a different tenant
      await useTenantStore.getState().setCurrentTenant('tenant-789');

      const state = useTenantStore.getState();
      expect(state.currentTenantId).toBe('tenant-789');
      expect(state.currentTenant?.name).toBe('Beta Inc');
    });

    it('should persist the new tenant ID to localStorage', async () => {
      await useTenantStore.getState().fetchAvailableTenants();
      await useTenantStore.getState().setCurrentTenant('tenant-789');

      expect(localStorage.getItem('bastion-current-tenant')).toBe('tenant-789');
    });

    it('should fetch tenant details if not in available tenants', async () => {
      await useTenantStore.getState().setCurrentTenant('tenant-456');

      const state = useTenantStore.getState();
      expect(state.currentTenantId).toBe('tenant-456');
      // The getTenant API handler returns details for the tenant
      expect(state.currentTenant).toBeTruthy();
      expect(state.currentTenant?.name).toBe('Acme Corp');
    });
  });

  describe('checkPlatformAdmin', () => {
    it('should set isPlatformAdmin to true for platform admins', async () => {
      await useTenantStore.getState().checkPlatformAdmin();

      expect(useTenantStore.getState().isPlatformAdmin).toBe(true);
    });
  });

  describe('clear', () => {
    it('should reset all tenant state', async () => {
      // Set up some state first
      await useTenantStore.getState().fetchAvailableTenants();
      expect(useTenantStore.getState().availableTenants).toHaveLength(2);

      // Clear it
      useTenantStore.getState().clear();

      const state = useTenantStore.getState();
      expect(state.currentTenantId).toBeNull();
      expect(state.currentTenant).toBeNull();
      expect(state.availableTenants).toEqual([]);
      expect(state.isLoading).toBe(false);
      expect(state.isPlatformAdmin).toBe(false);
    });

    it('should remove persisted tenant ID from localStorage', async () => {
      await useTenantStore.getState().fetchAvailableTenants();
      expect(localStorage.getItem('bastion-current-tenant')).toBeTruthy();

      useTenantStore.getState().clear();

      expect(localStorage.getItem('bastion-current-tenant')).toBeNull();
    });
  });
});

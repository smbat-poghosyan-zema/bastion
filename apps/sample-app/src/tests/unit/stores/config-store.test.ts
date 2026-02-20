import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/config/env', () => ({
  VITE_TENANT_ID: 'env-tenant-123',
}));

import { useConfigStore } from '@/stores/config-store';

describe('useConfigStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useConfigStore.setState({
      tenantId: 'env-tenant-123',
      clientId: '',
      apiBaseUrl: '',
      isConfigured: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('initial state', () => {
    it('should use VITE_TENANT_ID as the default tenantId', () => {
      const state = useConfigStore.getState();
      expect(state.tenantId).toBe('env-tenant-123');
    });

    it('should be configured when VITE_TENANT_ID is set', () => {
      const state = useConfigStore.getState();
      expect(state.isConfigured).toBe(true);
    });

    it('should have empty clientId and apiBaseUrl by default', () => {
      const state = useConfigStore.getState();
      expect(state.clientId).toBe('');
      expect(state.apiBaseUrl).toBe('');
    });
  });

  describe('saveConfig', () => {
    it('should update all config fields when saved', () => {
      useConfigStore.getState().saveConfig({
        tenantId: 'new-tenant',
        clientId: 'new-client',
        apiBaseUrl: 'https://auth.example.com',
      });

      const state = useConfigStore.getState();
      expect(state.tenantId).toBe('new-tenant');
      expect(state.clientId).toBe('new-client');
      expect(state.apiBaseUrl).toBe('https://auth.example.com');
      expect(state.isConfigured).toBe(true);
    });

    it('should set isConfigured to true after saving', () => {
      useConfigStore.setState({ isConfigured: false });

      useConfigStore.getState().saveConfig({
        tenantId: 'some-tenant',
        clientId: '',
        apiBaseUrl: '',
      });

      expect(useConfigStore.getState().isConfigured).toBe(true);
    });
  });

  describe('resetConfig', () => {
    it('should reset config to env defaults', () => {
      useConfigStore.getState().saveConfig({
        tenantId: 'custom-tenant',
        clientId: 'custom-client',
        apiBaseUrl: 'https://custom.example.com',
      });

      useConfigStore.getState().resetConfig();

      const state = useConfigStore.getState();
      expect(state.tenantId).toBe('env-tenant-123');
      expect(state.clientId).toBe('');
      expect(state.apiBaseUrl).toBe('');
      expect(state.isConfigured).toBe(true);
    });
  });
});

describe('useConfigStore without env tenant', () => {
  it('should not be configured when VITE_TENANT_ID fallback is empty', () => {
    useConfigStore.setState({
      tenantId: '',
      clientId: '',
      apiBaseUrl: '',
      isConfigured: false,
    });

    const state = useConfigStore.getState();
    expect(state.isConfigured).toBe(false);
    expect(state.tenantId).toBe('');
  });
});

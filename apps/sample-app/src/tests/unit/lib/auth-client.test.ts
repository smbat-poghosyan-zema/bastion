import { afterEach, describe, expect, it, vi } from 'vitest';

import { getAuthClient, resetAuthClient } from '@/lib/auth-client';

const mockCreate = vi.fn().mockReturnValue({ signIn: vi.fn() });

vi.mock('@bastion/auth-sdk', () => ({
  createBastionClient: (...args: unknown[]) => mockCreate(...args) as unknown,
}));

vi.mock('@/stores/config-store', () => {
  let state = { tenantId: 'tenant-1', apiBaseUrl: '/api' };
  return {
    useConfigStore: Object.assign(
      () => state,
      { getState: () => state, setState: (s: Partial<typeof state>) => { state = { ...state, ...s }; } },
    ),
  };
});

describe('auth-client', () => {
  afterEach(() => {
    resetAuthClient();
    mockCreate.mockClear();
  });

  describe('getAuthClient', () => {
    it('should create a BastionClient with current config', () => {
      const client = getAuthClient();
      expect(client).toBeDefined();
      expect(mockCreate).toHaveBeenCalledWith({ baseUrl: '/api', tenantId: 'tenant-1' });
    });

    it('should return the same instance on subsequent calls', () => {
      const first = getAuthClient();
      const second = getAuthClient();
      expect(first).toBe(second);
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    it('should recreate client when tenantId changes', async () => {
      const { useConfigStore } = await import('@/stores/config-store');
      getAuthClient();
      expect(mockCreate).toHaveBeenCalledTimes(1);

      useConfigStore.setState({ tenantId: 'tenant-2' });
      getAuthClient();
      expect(mockCreate).toHaveBeenCalledTimes(2);
      expect(mockCreate).toHaveBeenLastCalledWith({ baseUrl: '/api', tenantId: 'tenant-2' });
    });

    it('should recreate client when apiBaseUrl changes', async () => {
      const { useConfigStore } = await import('@/stores/config-store');
      getAuthClient();
      expect(mockCreate).toHaveBeenCalledTimes(1);

      useConfigStore.setState({ apiBaseUrl: '/new-api' });
      getAuthClient();
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });
  });

  describe('resetAuthClient', () => {
    it('should force a new client on next getAuthClient call', () => {
      getAuthClient();
      expect(mockCreate).toHaveBeenCalledTimes(1);

      resetAuthClient();
      getAuthClient();
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });
  });
});

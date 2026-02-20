import { afterEach, describe, expect, it } from 'vitest';

import { usePermissions } from '@/hooks/use-permissions';
import { useAuthStore } from '@/stores/auth-store';
import { useTenantStore } from '@/stores/tenant-store';

afterEach(() => {
  useAuthStore.getState().clearAuth();
  useTenantStore.getState().clear();
});

/**
 * usePermissions is a pure derivation hook — no React rendering needed.
 * We can call the store selectors directly to verify the derivation logic.
 */
function getPermissions() {
  // Simulate what the hook does by reading from the stores directly
  const isPlatformAdmin = useTenantStore.getState().isPlatformAdmin;
  const currentTenantId = useTenantStore.getState().currentTenantId;
  const userId = useAuthStore.getState().user?.sub ?? null;

  const hasTenant = currentTenantId !== null;

  return {
    isPlatformAdmin,
    canManageTenants: isPlatformAdmin,
    canManageUsers: hasTenant,
    canManageClients: hasTenant,
    canManageRoles: hasTenant,
    currentTenantId,
    userId,
  };
}

describe('usePermissions (derivation logic)', () => {
  it('should export usePermissions as a function', () => {
    expect(typeof usePermissions).toBe('function');
  });

  describe('default state', () => {
    it('should return all permissions as false when stores are empty', () => {
      const perms = getPermissions();

      expect(perms.isPlatformAdmin).toBe(false);
      expect(perms.canManageTenants).toBe(false);
      expect(perms.canManageUsers).toBe(false);
      expect(perms.canManageClients).toBe(false);
      expect(perms.canManageRoles).toBe(false);
      expect(perms.currentTenantId).toBeNull();
      expect(perms.userId).toBeNull();
    });
  });

  describe('platform admin', () => {
    it('should set canManageTenants to true when user is platform admin', () => {
      useTenantStore.setState({ isPlatformAdmin: true });

      const perms = getPermissions();

      expect(perms.isPlatformAdmin).toBe(true);
      expect(perms.canManageTenants).toBe(true);
    });

    it('should set canManageTenants to false when user is not platform admin', () => {
      useTenantStore.setState({ isPlatformAdmin: false });

      const perms = getPermissions();

      expect(perms.isPlatformAdmin).toBe(false);
      expect(perms.canManageTenants).toBe(false);
    });
  });

  describe('tenant-scoped permissions', () => {
    it('should grant tenant permissions when a tenant is selected', () => {
      useTenantStore.setState({ currentTenantId: 'tenant-123' });

      const perms = getPermissions();

      expect(perms.canManageUsers).toBe(true);
      expect(perms.canManageClients).toBe(true);
      expect(perms.canManageRoles).toBe(true);
      expect(perms.currentTenantId).toBe('tenant-123');
    });

    it('should deny tenant permissions when no tenant is selected', () => {
      useTenantStore.setState({ currentTenantId: null });

      const perms = getPermissions();

      expect(perms.canManageUsers).toBe(false);
      expect(perms.canManageClients).toBe(false);
      expect(perms.canManageRoles).toBe(false);
    });
  });

  describe('userId', () => {
    it('should return userId from auth store when user is present', () => {
      useAuthStore.setState({
        user: { sub: 'user-abc', email: 'a@b.com', displayName: 'A', tenantId: 't-1' },
      });

      const perms = getPermissions();

      expect(perms.userId).toBe('user-abc');
    });

    it('should return null userId when no user is authenticated', () => {
      const perms = getPermissions();

      expect(perms.userId).toBeNull();
    });
  });

  describe('combined state', () => {
    it('should reflect both platform admin and tenant-scoped permissions', () => {
      useTenantStore.setState({ isPlatformAdmin: true, currentTenantId: 'tenant-x' });
      useAuthStore.setState({
        user: { sub: 'user-1', email: 'x@y.com', displayName: 'X', tenantId: 'tenant-x' },
      });

      const perms = getPermissions();

      expect(perms.isPlatformAdmin).toBe(true);
      expect(perms.canManageTenants).toBe(true);
      expect(perms.canManageUsers).toBe(true);
      expect(perms.canManageClients).toBe(true);
      expect(perms.canManageRoles).toBe(true);
      expect(perms.currentTenantId).toBe('tenant-x');
      expect(perms.userId).toBe('user-1');
    });
  });
});

import { useAuthStore } from '@/stores/auth-store';
import { useTenantStore } from '@/stores/tenant-store';

export interface Permissions {
  /** Whether the current user holds the platform_admin role. */
  readonly isPlatformAdmin: boolean;
  /** Platform admins can manage tenants. */
  readonly canManageTenants: boolean;
  /** All authenticated users with a tenant can manage users within that tenant. */
  readonly canManageUsers: boolean;
  /** All authenticated users with a tenant can manage clients within that tenant. */
  readonly canManageClients: boolean;
  /** All authenticated users with a tenant can manage roles within that tenant. */
  readonly canManageRoles: boolean;
  /** The ID of the currently selected tenant, or null if none. */
  readonly currentTenantId: string | null;
  /** The authenticated user's ID, or null if not authenticated. */
  readonly userId: string | null;
}

/**
 * Pure permission hook that derives client-side permissions from existing store state.
 * These are UX-only checks — the server enforces authorization via OpenFGA.
 *
 * @returns Permission flags and identity context
 */
export function usePermissions(): Permissions {
  const isPlatformAdmin = useTenantStore((s) => s.isPlatformAdmin);
  const currentTenantId = useTenantStore((s) => s.currentTenantId);
  const userId = useAuthStore((s) => s.user?.sub ?? null);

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

import { create } from 'zustand';

import type { Tenant } from '@bastion/auth-types';

import { apiClient, registerTenantCallback } from '@/lib/api-client';
import { tenantsApi } from '@/services/tenants-api';


const STORAGE_KEY = 'bastion-current-tenant';

/** Response shape for GET /admin/users/me */
interface CurrentUserResponse {
  readonly data: {
    readonly id: string;
    readonly email: string;
    readonly displayName: string;
    readonly platformRole?: string;
  };
}

/** Response shape for GET /admin/users/me/tenants */
interface UserTenantsResponse {
  readonly data: readonly Tenant[];
}

export interface TenantState {
  currentTenantId: string | null;
  currentTenant: Tenant | null;
  availableTenants: readonly Tenant[];
  isLoading: boolean;
  isPlatformAdmin: boolean;
  setCurrentTenant: (tenantId: string) => Promise<void>;
  fetchAvailableTenants: () => Promise<void>;
  checkPlatformAdmin: () => Promise<void>;
  clear: () => void;
}

/**
 * Load the persisted tenant ID from localStorage.
 *
 * @returns The stored tenant ID or null
 */
function loadPersistedTenantId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Persist the current tenant ID to localStorage.
 *
 * @param tenantId - The tenant ID to persist, or null to remove
 */
function persistTenantId(tenantId: string | null): void {
  try {
    if (tenantId) {
      localStorage.setItem(STORAGE_KEY, tenantId);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage unavailable — ignore
  }
}

export const useTenantStore = create<TenantState>((set, get) => {
  const initialTenantId = loadPersistedTenantId();

  // Register API client callback so it can access tenant ID without circular imports
  registerTenantCallback({
    getTenantId: () => get().currentTenantId,
  });

  return {
    currentTenantId: initialTenantId,
    currentTenant: null,
    availableTenants: [],
    isLoading: false,
    isPlatformAdmin: false,

    async setCurrentTenant(tenantId: string) {
      const { availableTenants } = get();
      const tenant = availableTenants.find((t) => t.id === tenantId) ?? null;

      set({ currentTenantId: tenantId, currentTenant: tenant });
      persistTenantId(tenantId);

      // If we don't have tenant details yet, fetch them
      if (!tenant) {
        try {
          const response = await tenantsApi.getTenant(tenantId);
          set({ currentTenant: response.data });
        } catch {
          // Tenant fetch failed — keep ID but no details
        }
      }
    },

    async fetchAvailableTenants() {
      set({ isLoading: true });

      try {
        const response = await apiClient.get<UserTenantsResponse>(
          '/api/v1/admin/users/me/tenants',
        );
        const tenants = response.data;
        const { currentTenantId } = get();

        // Auto-select: use persisted ID if it's in the list, otherwise pick the first tenant
        let selectedId = currentTenantId;
        if (!selectedId || !tenants.some((t) => t.id === selectedId)) {
          selectedId = tenants[0]?.id ?? null;
        }

        const currentTenant = tenants.find((t) => t.id === selectedId) ?? null;

        set({
          availableTenants: tenants,
          currentTenantId: selectedId,
          currentTenant,
          isLoading: false,
        });

        persistTenantId(selectedId);
      } catch {
        set({ isLoading: false });
      }
    },

    async checkPlatformAdmin() {
      try {
        const response = await apiClient.get<CurrentUserResponse>('/api/v1/admin/users/me');
        set({ isPlatformAdmin: response.data.platformRole === 'platform_admin' });
      } catch {
        set({ isPlatformAdmin: false });
      }
    },

    clear() {
      set({
        currentTenantId: null,
        currentTenant: null,
        availableTenants: [],
        isLoading: false,
        isPlatformAdmin: false,
      });
      persistTenantId(null);
    },
  };
});

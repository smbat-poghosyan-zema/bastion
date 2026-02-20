import { useTenantStore } from '@/stores/tenant-store';

/** Convenience hook for accessing the tenant store. */
export function useTenant() {
  return useTenantStore();
}

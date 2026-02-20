import { createBastionClient } from '@bastion/auth-sdk';

import type { BastionClient } from '@bastion/auth-sdk';

import { useConfigStore } from '@/stores/config-store';

let instance: BastionClient | null = null;
let cachedTenantId = '';
let cachedBaseUrl = '';

/**
 * Returns a BastionClient configured from the config store.
 * Lazily creates the client and recreates it when tenantId or apiBaseUrl change.
 *
 * @returns The BastionClient instance matching current config
 */
export function getAuthClient(): BastionClient {
  const { tenantId, apiBaseUrl } = useConfigStore.getState();

  if (!instance || cachedTenantId !== tenantId || cachedBaseUrl !== apiBaseUrl) {
    cachedTenantId = tenantId;
    cachedBaseUrl = apiBaseUrl;
    instance = createBastionClient({
      baseUrl: apiBaseUrl,
      tenantId,
    });
  }

  return instance;
}

/**
 * Clears the cached BastionClient instance, forcing a new one to be created
 * on the next call to getAuthClient().
 */
export function resetAuthClient(): void {
  instance = null;
  cachedTenantId = '';
  cachedBaseUrl = '';
}

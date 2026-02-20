import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { VITE_TENANT_ID } from '@/config/env';

/** Default API base URL for the Bastion auth server. */
const DEFAULT_API_BASE_URL = '';

/** localStorage key for persisted config state. */
const STORAGE_KEY = 'bastion-sample-config';

export interface ConfigState {
  tenantId: string;
  clientId: string;
  apiBaseUrl: string;
  isConfigured: boolean;
}

export interface ConfigActions {
  saveConfig: (config: { tenantId: string; clientId: string; apiBaseUrl: string }) => void;
  resetConfig: () => void;
}

export type ConfigStore = ConfigState & ConfigActions;

/**
 * Returns the initial config state, using VITE_TENANT_ID as a fallback.
 *
 * @returns Default config state
 */
function getInitialState(): ConfigState {
  const envTenantId = VITE_TENANT_ID ?? '';
  return {
    tenantId: envTenantId,
    clientId: '',
    apiBaseUrl: DEFAULT_API_BASE_URL,
    isConfigured: envTenantId.length > 0,
  };
}

/**
 * Zustand store for Bastion connection configuration.
 * Persists tenantId, clientId, and apiBaseUrl to localStorage.
 * Falls back to VITE_TENANT_ID environment variable when no config is saved.
 */
export const useConfigStore = create<ConfigStore>()(
  persist(
    (set) => ({
      ...getInitialState(),

      saveConfig(config) {
        set({
          tenantId: config.tenantId,
          clientId: config.clientId,
          apiBaseUrl: config.apiBaseUrl,
          isConfigured: true,
        });
      },

      resetConfig() {
        set(getInitialState());
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        tenantId: state.tenantId,
        clientId: state.clientId,
        apiBaseUrl: state.apiBaseUrl,
        isConfigured: state.isConfigured,
      }),
    },
  ),
);

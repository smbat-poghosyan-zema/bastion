import { create } from 'zustand';

import type { TokenResponse } from '@bastion/auth-types';

import { registerAuthCallbacks, setLoggingOut } from '@/lib/api-client';
import { queryClient } from '@/lib/query-client';
import { authApi } from '@/services/auth-api';
import { mfaApi } from '@/services/mfa-api';
import { useTenantStore } from '@/stores/tenant-store';


interface AuthUser {
  sub: string;
  email: string;
  displayName: string;
  tenantId: string;
}

interface MfaPending {
  mfaChallengeToken: string;
  availableMethods: string[];
}

/** Input for the registerTenant action. */
interface RegisterTenantInput {
  organizationName: string;
  email: string;
  password: string;
  displayName: string;
}

export interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  mfaPending: MfaPending | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  registerTenant: (input: RegisterTenantInput) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
  fetchUser: () => void;
  setMfaPending: (challenge: MfaPending | null) => void;
  completeMfa: (mfaChallengeToken: string, method: string, code: string) => Promise<void>;
  completeSocialSignIn: (ticket: string) => Promise<void>;
  clearAuth: () => void;
  initialize: () => Promise<void>;
}

/**
 * Decode the JWT payload to extract user claims.
 *
 * @param token - JWT access token
 * @returns Decoded user info or null if decoding fails
 */
function decodeJwtPayload(token: string): AuthUser | null {
  try {
    const parts = token.split('.');
    const payload = parts[1];
    if (!payload) return null;
    const decoded = JSON.parse(atob(payload)) as Record<string, unknown>;
    return {
      sub: (decoded.sub as string) ?? '',
      email: (decoded.email as string) ?? '',
      displayName: (decoded.display_name as string) ?? (decoded.displayName as string) ?? '',
      tenantId: (decoded.tenant_id as string) ?? (decoded.tenantId as string) ?? '',
    };
  } catch {
    return null;
  }
}

function storeTokens(set: (partial: Partial<AuthState>) => void, data: TokenResponse): void {
  set({
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? null,
    isAuthenticated: true,
    mfaPending: null,
  });
}

export const useAuthStore = create<AuthState>((set, get) => {
  // Register API client callbacks so it can access tokens without circular imports
  registerAuthCallbacks({
    getTokens: () => ({
      accessToken: get().accessToken,
      refreshToken: get().refreshToken,
    }),
    setTokens: (accessToken, refreshToken) => {
      set({ accessToken, refreshToken, isAuthenticated: true });
      get().fetchUser();
    },
    onAuthFailure: () => {
      get().clearAuth();
      window.location.href = '/sign-in';
    },
  });

  return {
    accessToken: null,
    refreshToken: null,
    user: null,
    isAuthenticated: false,
    isLoading: true,
    mfaPending: null,

    async signIn(email, password) {
      const result = await authApi.signIn({ email, password });

      if ('mfaRequired' in result && result.mfaRequired) {
        set({
          mfaPending: {
            mfaChallengeToken: result.mfaChallengeToken,
            availableMethods: [...result.availableMethods],
          },
        });
        return;
      }

      storeTokens(set, result as TokenResponse);
      get().fetchUser();
      void useTenantStore.getState().fetchAvailableTenants();
      void useTenantStore.getState().checkPlatformAdmin();
    },

    async signUp(email, password, displayName) {
      const data = await authApi.signUp({ email, password, displayName });
      storeTokens(set, data);
      get().fetchUser();
      void useTenantStore.getState().fetchAvailableTenants();
      void useTenantStore.getState().checkPlatformAdmin();
    },

    async registerTenant(input) {
      const response = await authApi.registerTenant(input);
      storeTokens(set, response.data.tokens);
      get().fetchUser();
      try {
        await useTenantStore.getState().fetchAvailableTenants();
        await useTenantStore.getState().checkPlatformAdmin();
      } catch {
        // Non-fatal: tenant context will be populated on next navigation
      }
    },

    async signOut() {
      const { refreshToken } = get();

      setLoggingOut(true);
      try {
        if (refreshToken) {
          await authApi.logout(refreshToken);
        }
      } catch {
        // Best-effort: always clear local state even if the server call fails
      } finally {
        setLoggingOut(false);
        get().clearAuth();
        queryClient.clear();
        window.location.href = '/sign-in';
      }
    },

    async refreshSession() {
      const { refreshToken } = get();
      if (!refreshToken) return false;

      try {
        const data = await authApi.refreshTokens({ refreshToken });
        storeTokens(set, data);
        get().fetchUser();
        void useTenantStore.getState().fetchAvailableTenants();
        void useTenantStore.getState().checkPlatformAdmin();
        return true;
      } catch {
        get().clearAuth();
        return false;
      }
    },

    fetchUser() {
      const { accessToken } = get();
      if (!accessToken) return;
      const user = decodeJwtPayload(accessToken);
      set({ user });
    },

    setMfaPending(challenge) {
      set({ mfaPending: challenge });
    },

    async completeMfa(mfaChallengeToken, method, code) {
      const data = await mfaApi.verifyMFA({
        mfaChallengeToken,
        method: method as 'totp' | 'backup_code',
        code,
      });
      storeTokens(set, data);
      get().fetchUser();
      void useTenantStore.getState().fetchAvailableTenants();
      void useTenantStore.getState().checkPlatformAdmin();
    },

    async completeSocialSignIn(ticket) {
      const data = await authApi.exchangeSocialTicket(ticket);
      storeTokens(set, data);
      get().fetchUser();
      void useTenantStore.getState().fetchAvailableTenants();
      void useTenantStore.getState().checkPlatformAdmin();
    },

    clearAuth() {
      set({
        accessToken: null,
        refreshToken: null,
        user: null,
        isAuthenticated: false,
        mfaPending: null,
      });
      useTenantStore.getState().clear();
    },

    async initialize() {
      set({ isLoading: true });
      const { refreshToken } = get();
      if (refreshToken) {
        await get().refreshSession();
      }
      set({ isLoading: false });
    },
  };
});

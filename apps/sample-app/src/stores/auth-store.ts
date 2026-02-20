import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { TokenResponse } from '@bastion/auth-types';

import { registerAuthCallbacks, setLoggingOut } from '@/lib/api-client';
import { getAuthClient } from '@/lib/auth-client';

interface AuthUser {
  sub: string;
  email: string;
  displayName: string;
  tenantId: string;
}

export interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
  clearAuth: () => void;
  initialize: () => Promise<void>;
}

/**
 * Decode the JWT payload to extract user claims.
 *
 * @param token - JWT access token
 * @returns Decoded user info or null if decoding fails
 */
export function decodeJwtPayload(token: string): AuthUser | null {
  try {
    const parts = token.split('.');
    const payload = parts[1];
    if (!payload) return null;
    const decoded = JSON.parse(atob(payload)) as Record<string, unknown>;
    return {
      sub: (decoded['sub'] as string | undefined) ?? '',
      email: (decoded['email'] as string | undefined) ?? '',
      displayName:
        (decoded['display_name'] as string | undefined) ??
        (decoded['displayName'] as string | undefined) ??
        '',
      tenantId:
        (decoded['tenant_id'] as string | undefined) ??
        (decoded['tenantId'] as string | undefined) ??
        '',
    };
  } catch {
    return null;
  }
}

/**
 * Store tokens from a TokenResponse into the Zustand state.
 *
 * @param set - Zustand set function
 * @param data - Token response from the server
 */
function storeTokens(set: (partial: Partial<AuthState>) => void, data: TokenResponse): void {
  set({
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? null,
    isAuthenticated: true,
  });
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => {
      registerAuthCallbacks({
        getTokens: () => ({
          accessToken: get().accessToken,
          refreshToken: get().refreshToken,
        }),
        setTokens: (accessToken, refreshToken) => {
          set({ accessToken, refreshToken, isAuthenticated: true });
          const user = decodeJwtPayload(accessToken);
          set({ user });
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

        async signIn(email, password) {
          const client = getAuthClient();
          const data = await client.signIn({ email, password });
          storeTokens(set, data);
          const user = decodeJwtPayload(data.accessToken);
          set({ user });
        },

        async signUp(email, password, displayName) {
          const client = getAuthClient();
          const data = await client.signUp({ email, password, displayName });
          storeTokens(set, data);
          const user = decodeJwtPayload(data.accessToken);
          set({ user });
        },

        async signOut() {
          const { accessToken, refreshToken } = get();

          setLoggingOut(true);
          try {
            if (accessToken) {
              const client = getAuthClient();
              await client.logout({ accessToken, refreshToken: refreshToken ?? undefined });
            }
          } catch {
            // Best-effort: always clear local state even if the server call fails
          } finally {
            setLoggingOut(false);
            get().clearAuth();
            window.location.href = '/sign-in';
          }
        },

        async refreshSession() {
          const { refreshToken } = get();
          if (!refreshToken) return false;

          try {
            const client = getAuthClient();
            const data = await client.refreshTokens({ refreshToken });
            storeTokens(set, data);
            const user = decodeJwtPayload(data.accessToken);
            set({ user });
            return true;
          } catch {
            get().clearAuth();
            return false;
          }
        },

        clearAuth() {
          set({
            accessToken: null,
            refreshToken: null,
            user: null,
            isAuthenticated: false,
          });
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
    },
    {
      name: 'bastion-sample-auth',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
);

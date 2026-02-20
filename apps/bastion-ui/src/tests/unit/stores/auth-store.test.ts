import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '@/stores/auth-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

describe('useAuthStore', () => {
  beforeEach(() => {
    useAuthStore.setState({ isLoading: false });
  });

  describe('signIn', () => {
    it('should set tokens and user on successful sign-in', async () => {
      await useAuthStore.getState().signIn('test@example.com', 'password123');

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.accessToken).toBeTruthy();
      expect(state.refreshToken).toBe('test-refresh-token');
      expect(state.user).toBeTruthy();
      expect(state.user?.email).toBe('test@example.com');
    });

    it('should set mfaPending when MFA is required', async () => {
      await useAuthStore.getState().signIn('mfa@example.com', 'password123');

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.mfaPending).toEqual({
        mfaChallengeToken: 'mfa-challenge-token',
        availableMethods: ['totp'],
      });
    });

    it('should throw on invalid credentials', async () => {
      await expect(
        useAuthStore.getState().signIn('test@example.com', 'wrong-password'),
      ).rejects.toThrow();
    });
  });

  describe('signUp', () => {
    it('should set tokens and user on successful sign-up', async () => {
      await useAuthStore.getState().signUp('new@example.com', 'password123', 'New User');

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.accessToken).toBeTruthy();
    });
  });

  describe('signOut', () => {
    it('should clear auth state on sign-out', async () => {
      // First sign in
      await useAuthStore.getState().signIn('test@example.com', 'password123');
      expect(useAuthStore.getState().isAuthenticated).toBe(true);

      // Then sign out
      await useAuthStore.getState().signOut();

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.accessToken).toBeNull();
      expect(state.refreshToken).toBeNull();
      expect(state.user).toBeNull();
    });
  });

  describe('refreshSession', () => {
    it('should return true on successful refresh', async () => {
      useAuthStore.setState({ refreshToken: 'test-refresh-token' });

      const result = await useAuthStore.getState().refreshSession();
      expect(result).toBe(true);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });

    it('should return false when no refresh token', async () => {
      const result = await useAuthStore.getState().refreshSession();
      expect(result).toBe(false);
    });

    it('should clear auth on failed refresh', async () => {
      useAuthStore.setState({ refreshToken: 'expired-refresh', isAuthenticated: true });

      const result = await useAuthStore.getState().refreshSession();
      expect(result).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });

  describe('completeMfa', () => {
    it('should set tokens after MFA verification', async () => {
      useAuthStore.setState({
        mfaPending: { mfaChallengeToken: 'challenge', availableMethods: ['totp'] },
      });

      await useAuthStore.getState().completeMfa('challenge', 'totp', '123456');

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.mfaPending).toBeNull();
    });
  });

  describe('clearAuth', () => {
    it('should reset all auth state', () => {
      useAuthStore.setState({
        accessToken: 'token',
        refreshToken: 'refresh',
        user: { sub: '1', email: 'a@b.com', displayName: 'A', tenantId: 't1' },
        isAuthenticated: true,
        mfaPending: { mfaChallengeToken: 'x', availableMethods: ['totp'] },
      });

      useAuthStore.getState().clearAuth();

      const state = useAuthStore.getState();
      expect(state.accessToken).toBeNull();
      expect(state.refreshToken).toBeNull();
      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(state.mfaPending).toBeNull();
    });
  });
});

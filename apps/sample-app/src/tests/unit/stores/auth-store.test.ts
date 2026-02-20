import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { decodeJwtPayload, useAuthStore } from '@/stores/auth-store';

/**
 * Build a fake JWT with the given payload (base64url-encoded, no signature verification).
 */
function fakeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'ES256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.fake-signature`;
}

const TEST_TOKEN = fakeJwt({
  sub: 'user-123',
  email: 'test@example.com',
  display_name: 'Test User',
  tenant_id: 'tenant-456',
});

const TOKEN_RESPONSE = {
  accessToken: TEST_TOKEN,
  tokenType: 'Bearer' as const,
  expiresIn: 900,
  refreshToken: 'refresh-token-abc',
};

const mockClient = {
  signIn: vi.fn().mockResolvedValue(TOKEN_RESPONSE),
  signUp: vi.fn().mockResolvedValue(TOKEN_RESPONSE),
  refreshTokens: vi.fn().mockResolvedValue(TOKEN_RESPONSE),
  logout: vi.fn().mockResolvedValue(undefined),
};

vi.mock('@/lib/auth-client', () => ({
  getAuthClient: () => mockClient,
}));

vi.mock('@/lib/api-client', () => ({
  registerAuthCallbacks: vi.fn(),
  setLoggingOut: vi.fn(),
}));

describe('decodeJwtPayload', () => {
  it('should decode a valid JWT payload', () => {
    const result = decodeJwtPayload(TEST_TOKEN);
    expect(result).toEqual({
      sub: 'user-123',
      email: 'test@example.com',
      displayName: 'Test User',
      tenantId: 'tenant-456',
    });
  });

  it('should handle displayName field variant', () => {
    const token = fakeJwt({ sub: 's1', email: 'e@e.com', displayName: 'DN', tenantId: 't1' });
    const result = decodeJwtPayload(token);
    expect(result?.displayName).toBe('DN');
    expect(result?.tenantId).toBe('t1');
  });

  it('should return null for an invalid token', () => {
    expect(decodeJwtPayload('not-a-jwt')).toBeNull();
  });

  it('should return null for a token with invalid base64 payload', () => {
    expect(decodeJwtPayload('header.!!!invalid.sig')).toBeNull();
  });

  it('should default missing fields to empty strings', () => {
    const token = fakeJwt({});
    const result = decodeJwtPayload(token);
    expect(result).toEqual({ sub: '', email: '', displayName: '', tenantId: '' });
  });
});

describe('useAuthStore', () => {
  beforeEach(() => {
    mockClient.signIn.mockResolvedValue(TOKEN_RESPONSE);
    mockClient.signUp.mockResolvedValue(TOKEN_RESPONSE);
    mockClient.refreshTokens.mockResolvedValue(TOKEN_RESPONSE);
    mockClient.logout.mockResolvedValue(undefined);

    useAuthStore.setState({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
      isLoading: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    mockClient.signIn.mockReset();
    mockClient.signUp.mockReset();
    mockClient.refreshTokens.mockReset();
    mockClient.logout.mockReset();
  });

  describe('signIn', () => {
    it('should set tokens and user on successful sign-in', async () => {
      await useAuthStore.getState().signIn('test@example.com', 'password123');

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.accessToken).toBe(TEST_TOKEN);
      expect(state.refreshToken).toBe('refresh-token-abc');
      expect(state.user).toEqual({
        sub: 'user-123',
        email: 'test@example.com',
        displayName: 'Test User',
        tenantId: 'tenant-456',
      });
    });
  });

  describe('signUp', () => {
    it('should set tokens and user on successful sign-up', async () => {
      await useAuthStore.getState().signUp('new@example.com', 'password123', 'New User');

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.accessToken).toBe(TEST_TOKEN);
      expect(state.user).toBeTruthy();
    });
  });

  describe('signOut', () => {
    it('should clear auth state on sign-out', async () => {
      // First sign in
      useAuthStore.setState({
        accessToken: TEST_TOKEN,
        refreshToken: 'refresh-token-abc',
        user: { sub: 'user-123', email: 'test@example.com', displayName: 'Test User', tenantId: 'tenant-456' },
        isAuthenticated: true,
      });

      // Mock window.location.href
      const locationHrefSpy = vi.spyOn(window, 'location', 'get').mockReturnValue({
        ...window.location,
        href: '',
      } as Location);

      await useAuthStore.getState().signOut();

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.accessToken).toBeNull();
      expect(state.refreshToken).toBeNull();
      expect(state.user).toBeNull();

      locationHrefSpy.mockRestore();
    });
  });

  describe('refreshSession', () => {
    it('should return true on successful refresh', async () => {
      useAuthStore.setState({ refreshToken: 'refresh-token-abc' });

      const result = await useAuthStore.getState().refreshSession();
      expect(result).toBe(true);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().accessToken).toBe(TEST_TOKEN);
    });

    it('should return false when no refresh token', async () => {
      const result = await useAuthStore.getState().refreshSession();
      expect(result).toBe(false);
    });

    it('should clear auth on failed refresh', async () => {
      mockClient.refreshTokens.mockRejectedValueOnce(new Error('expired'));

      useAuthStore.setState({ refreshToken: 'expired-token', isAuthenticated: true });

      const result = await useAuthStore.getState().refreshSession();
      expect(result).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });

  describe('clearAuth', () => {
    it('should reset all auth state', () => {
      useAuthStore.setState({
        accessToken: 'token',
        refreshToken: 'refresh',
        user: { sub: '1', email: 'a@b.com', displayName: 'A', tenantId: 't1' },
        isAuthenticated: true,
      });

      useAuthStore.getState().clearAuth();

      const state = useAuthStore.getState();
      expect(state.accessToken).toBeNull();
      expect(state.refreshToken).toBeNull();
      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
    });
  });

  describe('initialize', () => {
    it('should refresh session when refresh token exists', async () => {
      useAuthStore.setState({ refreshToken: 'refresh-token-abc', isLoading: true });

      await useAuthStore.getState().initialize();

      const state = useAuthStore.getState();
      expect(state.isLoading).toBe(false);
      expect(state.isAuthenticated).toBe(true);
    });

    it('should set isLoading false when no refresh token', async () => {
      useAuthStore.setState({ isLoading: true });

      await useAuthStore.getState().initialize();

      expect(useAuthStore.getState().isLoading).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });
});

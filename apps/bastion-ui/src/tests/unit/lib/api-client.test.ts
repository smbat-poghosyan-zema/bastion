import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiClient, registerAuthCallbacks, registerTenantCallback } from '@/lib/api-client';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

describe('apiClient', () => {
  beforeEach(() => {
    registerAuthCallbacks({
      getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
      setTokens: vi.fn(),
      onAuthFailure: vi.fn(),
    });
  });

  describe('get', () => {
    it('should make a GET request and return data', async () => {
      const result = await apiClient.get<{ sessions: unknown[] }>('/api/v1/sessions');
      expect(result).toHaveProperty('sessions');
      expect(Array.isArray(result.sessions)).toBe(true);
    });
  });

  describe('post', () => {
    it('should make a POST request with body', async () => {
      const result = await apiClient.post<{ success: boolean }>('/api/v1/auth/logout', {}, { skipAuth: false });
      expect(result).toEqual({ success: true });
    });
  });

  describe('header injection', () => {
    it('should inject Authorization header when token is available', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await apiClient.get('/api/v1/sessions');
      const callArgs = fetchSpy.mock.calls[0];
      expect(callArgs).toBeDefined();
      const options = callArgs?.[1] as RequestInit | undefined;
      const headers = options?.headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer test-token');
    });

    it('should skip Authorization header when skipAuth is true', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await apiClient.post('/api/v1/auth/sign-up', { email: 'a@b.com', password: 'test1234', displayName: 'Test' }, { skipAuth: true });
      const callArgs = fetchSpy.mock.calls[0];
      const options = callArgs?.[1] as RequestInit | undefined;
      const headers = options?.headers as Record<string, string>;
      expect(headers['Authorization']).toBeUndefined();
    });

    it('should include Content-Type header when request has a body', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await apiClient.post('/api/v1/auth/sign-up', { email: 'a@b.com', password: 'test1234', displayName: 'Test' }, { skipAuth: true });
      const callArgs = fetchSpy.mock.calls[0];
      const options = callArgs?.[1] as RequestInit | undefined;
      const headers = options?.headers as Record<string, string>;
      expect(headers['Content-Type']).toBe('application/json');
    });

    it('should not include Content-Type header for GET requests', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await apiClient.get('/api/v1/sessions');
      const callArgs = fetchSpy.mock.calls[0];
      const options = callArgs?.[1] as RequestInit | undefined;
      const headers = options?.headers as Record<string, string>;
      expect(headers['Content-Type']).toBeUndefined();
    });

    it('should inject x-tenant-id header from tenant callback', async () => {
      registerTenantCallback({ getTenantId: () => 'runtime-tenant-123' });
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await apiClient.get('/api/v1/sessions');
      const callArgs = fetchSpy.mock.calls[0];
      const options = callArgs?.[1] as RequestInit | undefined;
      const headers = options?.headers as Record<string, string>;
      expect(headers['x-tenant-id']).toBe('runtime-tenant-123');
      // Clean up
      registerTenantCallback({ getTenantId: () => null });
    });

    it('should fall back to env tenant ID when callback returns null', async () => {
      registerTenantCallback({ getTenantId: () => null });
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await apiClient.get('/api/v1/sessions');
      const callArgs = fetchSpy.mock.calls[0];
      const options = callArgs?.[1] as RequestInit | undefined;
      const headers = options?.headers as Record<string, string>;
      // When tenant callback returns null, the env.tenantId is used as fallback
      // The header should still be present (from VITE_TENANT_ID env var)
      expect(headers['x-tenant-id']).toBeDefined();
      expect(headers['x-tenant-id']).not.toBe('runtime-tenant-123');
    });
  });

  describe('401 refresh retry', () => {
    it('should retry with new token after refresh on 401', async () => {
      let callCount = 0;
      const mockSetTokens = vi.fn();

      registerAuthCallbacks({
        getTokens: () => {
          callCount++;
          // First call: no token (triggers 401), after refresh: has token
          return callCount <= 2
            ? { accessToken: null, refreshToken: 'test-refresh' }
            : { accessToken: 'new-token', refreshToken: 'test-refresh' };
        },
        setTokens: mockSetTokens,
        onAuthFailure: vi.fn(),
      });

      const result = await apiClient.get<{ sessions: unknown[] }>('/api/v1/sessions');
      expect(result).toHaveProperty('sessions');
      expect(mockSetTokens).toHaveBeenCalled();
    });

    it('should call onAuthFailure when refresh fails', async () => {
      const mockOnAuthFailure = vi.fn();
      registerAuthCallbacks({
        getTokens: () => ({ accessToken: null, refreshToken: 'expired-refresh' }),
        setTokens: vi.fn(),
        onAuthFailure: mockOnAuthFailure,
      });

      await expect(apiClient.get('/api/v1/sessions')).rejects.toThrow(ApiError);
      expect(mockOnAuthFailure).toHaveBeenCalled();
    });
  });

  describe('error parsing', () => {
    it('should parse error responses into ApiError', async () => {
      registerAuthCallbacks({
        getTokens: () => ({ accessToken: null, refreshToken: null }),
        setTokens: vi.fn(),
        onAuthFailure: vi.fn(),
      });

      try {
        await apiClient.post('/api/v1/auth/sign-in', { email: 'test@example.com', password: 'wrong-password' }, { skipAuth: true });
        expect.unreachable('Should have thrown');
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        const apiError = e as ApiError;
        expect(apiError.code).toBe('AUTH_INVALID_CREDENTIALS');
        expect(apiError.statusCode).toBe(401);
        expect(apiError.message).toBe('Invalid credentials');
      }
    });
  });
});

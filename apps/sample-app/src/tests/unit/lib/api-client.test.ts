import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiClient, registerAuthCallbacks, setLoggingOut } from '@/lib/api-client';

describe('apiClient', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();

    registerAuthCallbacks({
      getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
      setTokens: vi.fn(),
      onAuthFailure: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setLoggingOut(false);
  });

  describe('get', () => {
    it('should make a GET request and return data', async () => {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ items: [1, 2] }), { status: 200 }));

      const result = await apiClient.get<{ items: number[] }>('/api/v1/items');
      expect(result).toEqual({ items: [1, 2] });
      expect(mockFetch).toHaveBeenCalledOnce();

      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toContain('/api/v1/items');
      expect(init.method).toBe('GET');
    });
  });

  describe('post', () => {
    it('should make a POST request with JSON body', async () => {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ id: '1' }), { status: 201 }));

      const result = await apiClient.post<{ id: string }>('/api/v1/items', { name: 'test' });
      expect(result).toEqual({ id: '1' });

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(init.method).toBe('POST');
      expect(init.body).toBe(JSON.stringify({ name: 'test' }));
    });
  });

  describe('patch', () => {
    it('should make a PATCH request', async () => {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ updated: true }), { status: 200 }));

      const result = await apiClient.patch<{ updated: boolean }>('/api/v1/items/1', { name: 'new' });
      expect(result).toEqual({ updated: true });

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(init.method).toBe('PATCH');
    });
  });

  describe('del', () => {
    it('should handle 204 No Content response', async () => {
      mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));

      const result = await apiClient.del('/api/v1/items/1');
      expect(result).toBeUndefined();
    });
  });

  describe('header injection', () => {
    it('should inject Authorization header when token is available', async () => {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

      await apiClient.get('/api/v1/items');

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      const headers = init.headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer test-token');
    });

    it('should skip Authorization header when skipAuth is true', async () => {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

      await apiClient.post('/api/v1/auth/sign-in', { email: 'a@b.com', password: 'test' }, { skipAuth: true });

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      const headers = init.headers as Record<string, string>;
      expect(headers['Authorization']).toBeUndefined();
    });

    it('should include Content-Type header when body is present', async () => {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

      await apiClient.post('/api/v1/items', { name: 'test' });

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      const headers = init.headers as Record<string, string>;
      expect(headers['Content-Type']).toBe('application/json');
    });
  });

  describe('401 refresh retry', () => {
    it('should retry with new token after successful refresh on 401', async () => {
      const mockSetTokens = vi.fn();
      registerAuthCallbacks({
        getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
        setTokens: mockSetTokens,
        onAuthFailure: vi.fn(),
      });

      // First call: 401
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized', statusCode: 401 } }),
        { status: 401 },
      ));
      // Refresh call: success
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ accessToken: 'new-token', refreshToken: 'new-refresh' }),
        { status: 200 },
      ));
      // Retry call: success
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ items: [3] }),
        { status: 200 },
      ));

      const result = await apiClient.get<{ items: number[] }>('/api/v1/items');
      expect(result).toEqual({ items: [3] });
      expect(mockSetTokens).toHaveBeenCalledWith('new-token', 'new-refresh');
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it('should call onAuthFailure when refresh fails', async () => {
      const mockOnAuthFailure = vi.fn();
      registerAuthCallbacks({
        getTokens: () => ({ accessToken: 'test-token', refreshToken: 'expired-refresh' }),
        setTokens: vi.fn(),
        onAuthFailure: mockOnAuthFailure,
      });

      // First call: 401
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized', statusCode: 401 } }),
        { status: 401 },
      ));
      // Refresh call: fails
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ error: { code: 'INVALID_TOKEN', message: 'Invalid', statusCode: 401 } }),
        { status: 401 },
      ));

      await expect(apiClient.get('/api/v1/items')).rejects.toThrow(ApiError);
      expect(mockOnAuthFailure).toHaveBeenCalled();
    });

    it('should not attempt refresh when skipAuth is true', async () => {
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized', statusCode: 401 } }),
        { status: 401 },
      ));

      await expect(
        apiClient.post('/api/v1/auth/sign-in', {}, { skipAuth: true }),
      ).rejects.toThrow(ApiError);

      // Only 1 call — no refresh attempt
      expect(mockFetch).toHaveBeenCalledOnce();
    });

    it('should not attempt refresh when logging out', async () => {
      setLoggingOut(true);

      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized', statusCode: 401 } }),
        { status: 401 },
      ));

      await expect(apiClient.get('/api/v1/items')).rejects.toThrow(ApiError);
      expect(mockFetch).toHaveBeenCalledOnce();
    });

    it('should deduplicate concurrent 401 refresh attempts', async () => {
      const mockSetTokens = vi.fn();
      registerAuthCallbacks({
        getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
        setTokens: mockSetTokens,
        onAuthFailure: vi.fn(),
      });

      // Both initial calls return 401
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized', statusCode: 401 } }),
        { status: 401 },
      ));
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized', statusCode: 401 } }),
        { status: 401 },
      ));
      // Single refresh call (deduplicated)
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({ accessToken: 'new-token', refreshToken: 'new-refresh' }),
        { status: 200 },
      ));
      // Both retries succeed
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ a: 1 }), { status: 200 }));
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ b: 2 }), { status: 200 }));

      const [r1, r2] = await Promise.all([
        apiClient.get<{ a: number }>('/api/v1/a'),
        apiClient.get<{ b: number }>('/api/v1/b'),
      ]);

      expect(r1).toEqual({ a: 1 });
      expect(r2).toEqual({ b: 2 });
      // 2 initial + 1 refresh (shared) + 2 retries = 5
      expect(mockFetch).toHaveBeenCalledTimes(5);
    });
  });

  describe('error parsing', () => {
    it('should parse structured error responses into ApiError', async () => {
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({
          error: {
            code: 'AUTH_INVALID_CREDENTIALS',
            message: 'Invalid credentials',
            statusCode: 401,
          },
        }),
        { status: 401 },
      ));

      try {
        await apiClient.post('/api/v1/auth/sign-in', { email: 'a@b.com', password: 'wrong' }, { skipAuth: true });
        expect.unreachable('Should have thrown');
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        const apiError = e as ApiError;
        expect(apiError.code).toBe('AUTH_INVALID_CREDENTIALS');
        expect(apiError.statusCode).toBe(401);
        expect(apiError.message).toBe('Invalid credentials');
      }
    });

    it('should handle non-JSON error responses', async () => {
      mockFetch.mockResolvedValueOnce(new Response('Internal Server Error', {
        status: 500,
        statusText: 'Internal Server Error',
      }));

      try {
        await apiClient.get('/api/v1/items');
        expect.unreachable('Should have thrown');
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        const apiError = e as ApiError;
        expect(apiError.code).toBe('UNKNOWN_ERROR');
        expect(apiError.statusCode).toBe(500);
      }
    });

    it('should include validation details when present', async () => {
      mockFetch.mockResolvedValueOnce(new Response(
        JSON.stringify({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Validation failed',
            statusCode: 400,
            details: [{ field: 'email', message: 'Invalid email' }],
          },
        }),
        { status: 400 },
      ));

      try {
        await apiClient.post('/api/v1/auth/sign-up', {}, { skipAuth: true });
        expect.unreachable('Should have thrown');
      } catch (e) {
        const apiError = e as ApiError;
        expect(apiError.details).toEqual([{ field: 'email', message: 'Invalid email' }]);
      }
    });
  });
});

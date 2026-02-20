import { describe, it, expect, vi, beforeEach } from 'vitest';

import { createBastionClient } from '../../src/client.js';
import { BastionApiError } from '../../src/errors.js';

import type { BastionClient } from '../../src/types.js';

function createMockFetch(status: number, body: unknown): typeof globalThis.fetch {
  return vi.fn<typeof globalThis.fetch>().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    headers: new Headers(),
    redirected: false,
    statusText: 'OK',
    type: 'basic' as ResponseType,
    url: '',
    clone: () => ({}) as Response,
    body: null,
    bodyUsed: false,
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
    blob: () => Promise.resolve(new Blob()),
    formData: () => Promise.resolve(new FormData()),
    text: () => Promise.resolve(''),
    bytes: () => Promise.resolve(new Uint8Array()),
  } satisfies Response);
}

const BASE_URL = 'https://auth.example.com';
const TENANT_ID = 'tenant-123';

const TOKEN_RESPONSE = {
  accessToken: 'access-token-value',
  tokenType: 'Bearer' as const,
  expiresIn: 900,
  refreshToken: 'refresh-token-value',
  idToken: 'id-token-value',
  scope: 'openid profile',
};

const USER_INFO_RESPONSE = {
  sub: '550e8400-e29b-41d4-a716-446655440000',
  email: 'user@example.com',
  emailVerified: true,
  displayName: 'Test User',
  avatarUrl: null,
  tenantId: TENANT_ID,
};

describe('createBastionClient', () => {
  let mockFetch: ReturnType<typeof vi.fn>;
  let client: BastionClient;

  beforeEach(() => {
    mockFetch = createMockFetch(200, TOKEN_RESPONSE) as ReturnType<typeof vi.fn>;
    client = createBastionClient({
      baseUrl: BASE_URL,
      tenantId: TENANT_ID,
      fetch: mockFetch as typeof globalThis.fetch,
    });
  });

  describe('signIn', () => {
    it('should return token response when credentials are valid', async () => {
      const result = await client.signIn({ email: 'user@example.com', password: 'password123456' });

      expect(result).toEqual(TOKEN_RESPONSE);
      expect(mockFetch).toHaveBeenCalledWith(
        `${BASE_URL}/api/v1/auth/sign-in`,
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ email: 'user@example.com', password: 'password123456' }),
        }),
      );
    });

    it('should include tenant ID header when making the request', async () => {
      await client.signIn({ email: 'user@example.com', password: 'password123456' });

      const callArgs = mockFetch.mock.calls[0] as [string, RequestInit];
      const headers = callArgs[1].headers as Record<string, string>;
      expect(headers['x-tenant-id']).toBe(TENANT_ID);
    });

    it('should include content-type header when making the request', async () => {
      await client.signIn({ email: 'user@example.com', password: 'password123456' });

      const callArgs = mockFetch.mock.calls[0] as [string, RequestInit];
      const headers = callArgs[1].headers as Record<string, string>;
      expect(headers['content-type']).toBe('application/json');
    });

    it('should throw BastionApiError when server returns 401', async () => {
      const errorBody = {
        error: {
          code: 'AUTH_INVALID_CREDENTIALS',
          message: 'Invalid credentials',
          statusCode: 401,
        },
      };
      mockFetch = createMockFetch(401, errorBody) as ReturnType<typeof vi.fn>;
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: mockFetch as typeof globalThis.fetch,
      });

      await expect(client.signIn({ email: 'user@example.com', password: 'wrong' })).rejects.toThrow(
        BastionApiError,
      );

      try {
        await client.signIn({ email: 'user@example.com', password: 'wrong' });
      } catch (error) {
        expect(error).toBeInstanceOf(BastionApiError);
        const apiError = error as BastionApiError;
        expect(apiError.code).toBe('AUTH_INVALID_CREDENTIALS');
        expect(apiError.statusCode).toBe(401);
      }
    });

    it('should throw BastionApiError with UNKNOWN_ERROR when response body is not parseable', async () => {
      const failingFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.reject(new Error('Not JSON')),
        headers: new Headers(),
        redirected: false,
        statusText: 'Error',
        type: 'basic' as ResponseType,
        url: '',
        clone: () => ({}) as Response,
        body: null,
        bodyUsed: false,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
        blob: () => Promise.resolve(new Blob()),
        formData: () => Promise.resolve(new FormData()),
        text: () => Promise.resolve(''),
        bytes: () => Promise.resolve(new Uint8Array()),
      } satisfies Response);
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: failingFetch as typeof globalThis.fetch,
      });

      try {
        await client.signIn({ email: 'user@example.com', password: 'test' });
      } catch (error) {
        expect(error).toBeInstanceOf(BastionApiError);
        const apiError = error as BastionApiError;
        expect(apiError.code).toBe('UNKNOWN_ERROR');
        expect(apiError.statusCode).toBe(500);
      }
    });

    it('should throw BastionApiError with details when server returns validation errors', async () => {
      const errorBody = {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
          statusCode: 400,
          details: [{ field: 'email', message: 'Invalid email' }],
        },
      };
      mockFetch = createMockFetch(400, errorBody) as ReturnType<typeof vi.fn>;
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: mockFetch as typeof globalThis.fetch,
      });

      try {
        await client.signIn({ email: 'bad', password: 'test' });
      } catch (error) {
        const apiError = error as BastionApiError;
        expect(apiError.details).toEqual([{ field: 'email', message: 'Invalid email' }]);
      }
    });

    it('should throw BastionApiError with retryAfter when server returns 429', async () => {
      const errorBody = {
        error: {
          code: 'RATE_LIMIT_ERROR',
          message: 'Too many requests',
          statusCode: 429,
          retryAfter: 60,
        },
      };
      mockFetch = createMockFetch(429, errorBody) as ReturnType<typeof vi.fn>;
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: mockFetch as typeof globalThis.fetch,
      });

      try {
        await client.signIn({ email: 'user@example.com', password: 'test' });
      } catch (error) {
        const apiError = error as BastionApiError;
        expect(apiError.retryAfter).toBe(60);
      }
    });
  });

  describe('signUp', () => {
    it('should return token response when registration succeeds', async () => {
      const result = await client.signUp({
        email: 'new@example.com',
        password: 'securePass12345',
        displayName: 'New User',
      });

      expect(result).toEqual(TOKEN_RESPONSE);
      expect(mockFetch).toHaveBeenCalledWith(
        `${BASE_URL}/api/v1/auth/sign-up`,
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            email: 'new@example.com',
            password: 'securePass12345',
            displayName: 'New User',
          }),
        }),
      );
    });
  });

  describe('refreshTokens', () => {
    it('should return new token response when refresh token is valid', async () => {
      const result = await client.refreshTokens({ refreshToken: 'refresh-token-abc' });

      expect(result).toEqual(TOKEN_RESPONSE);
      expect(mockFetch).toHaveBeenCalledWith(
        `${BASE_URL}/api/v1/auth/refresh`,
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ refreshToken: 'refresh-token-abc' }),
        }),
      );
    });
  });

  describe('revokeToken', () => {
    it('should call the revoke endpoint when revoking a token without hint', async () => {
      await client.revokeToken({ token: 'some-token' });

      expect(mockFetch).toHaveBeenCalledWith(
        `${BASE_URL}/api/v1/auth/revoke`,
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ token: 'some-token' }),
        }),
      );
    });

    it('should include tokenTypeHint when provided', async () => {
      await client.revokeToken({ token: 'some-token', tokenTypeHint: 'refresh_token' });

      expect(mockFetch).toHaveBeenCalledWith(
        `${BASE_URL}/api/v1/auth/revoke`,
        expect.objectContaining({
          body: JSON.stringify({ token: 'some-token', tokenTypeHint: 'refresh_token' }),
        }),
      );
    });

    it('should return void when revocation succeeds', async () => {
      const result = await client.revokeToken({ token: 'some-token' });
      expect(result).toBeUndefined();
    });
  });

  describe('logout', () => {
    it('should call the logout endpoint with authorization header when logging out', async () => {
      await client.logout({ accessToken: 'my-access-token' });

      const callArgs = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(callArgs[0]).toBe(`${BASE_URL}/api/v1/auth/logout`);
      const headers = callArgs[1].headers as Record<string, string>;
      expect(headers['authorization']).toBe('Bearer my-access-token');
    });

    it('should include refresh token in body when provided', async () => {
      await client.logout({ accessToken: 'my-access-token', refreshToken: 'my-refresh-token' });

      const callArgs = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(callArgs[1].body as string)).toEqual({ refreshToken: 'my-refresh-token' });
    });

    it('should send empty body when no refresh token is provided', async () => {
      await client.logout({ accessToken: 'my-access-token' });

      const callArgs = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(callArgs[1].body as string)).toEqual({});
    });

    it('should return void when logout succeeds', async () => {
      const result = await client.logout({ accessToken: 'token' });
      expect(result).toBeUndefined();
    });
  });

  describe('getUserInfo', () => {
    it('should return user info when the access token is valid', async () => {
      mockFetch = createMockFetch(200, USER_INFO_RESPONSE) as ReturnType<typeof vi.fn>;
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: mockFetch as typeof globalThis.fetch,
      });

      const result = await client.getUserInfo({ accessToken: 'valid-token' });

      expect(result).toEqual(USER_INFO_RESPONSE);
    });

    it('should include authorization header when fetching user info', async () => {
      mockFetch = createMockFetch(200, USER_INFO_RESPONSE) as ReturnType<typeof vi.fn>;
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: mockFetch as typeof globalThis.fetch,
      });

      await client.getUserInfo({ accessToken: 'my-token' });

      const callArgs = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(callArgs[0]).toBe(`${BASE_URL}/api/v1/auth/userinfo`);
      const headers = callArgs[1].headers as Record<string, string>;
      expect(headers['authorization']).toBe('Bearer my-token');
    });

    it('should use GET method when fetching user info', async () => {
      mockFetch = createMockFetch(200, USER_INFO_RESPONSE) as ReturnType<typeof vi.fn>;
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: mockFetch as typeof globalThis.fetch,
      });

      await client.getUserInfo({ accessToken: 'my-token' });

      const callArgs = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(callArgs[1].method).toBe('GET');
    });
  });

  describe('verifyAccessToken', () => {
    it('should throw BastionApiError when token is invalid', async () => {
      await expect(
        client.verifyAccessToken('invalid-token', {
          jwksUrl: 'https://auth.example.com/.well-known/jwks.json',
          issuer: 'https://auth.example.com',
          audience: 'bastion-api',
        }),
      ).rejects.toThrow(BastionApiError);
    });

    it('should throw with TOKEN_VERIFICATION_FAILED code when verification fails', async () => {
      try {
        await client.verifyAccessToken('bad-token', {
          jwksUrl: 'https://auth.example.com/.well-known/jwks.json',
          issuer: 'https://auth.example.com',
          audience: 'bastion-api',
        });
      } catch (error) {
        expect(error).toBeInstanceOf(BastionApiError);
        const apiError = error as BastionApiError;
        expect(apiError.code).toBe('TOKEN_VERIFICATION_FAILED');
        expect(apiError.statusCode).toBe(401);
      }
    });
  });

  describe('error parsing edge cases', () => {
    it('should handle error response with null body when server returns empty error', async () => {
      const failingFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue({
        ok: false,
        status: 502,
        json: () => Promise.resolve(null),
        headers: new Headers(),
        redirected: false,
        statusText: 'Bad Gateway',
        type: 'basic' as ResponseType,
        url: '',
        clone: () => ({}) as Response,
        body: null,
        bodyUsed: false,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
        blob: () => Promise.resolve(new Blob()),
        formData: () => Promise.resolve(new FormData()),
        text: () => Promise.resolve(''),
        bytes: () => Promise.resolve(new Uint8Array()),
      } satisfies Response);
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: failingFetch as typeof globalThis.fetch,
      });

      try {
        await client.signIn({ email: 'a@b.com', password: 'p' });
      } catch (error) {
        const apiError = error as BastionApiError;
        expect(apiError.code).toBe('UNKNOWN_ERROR');
        expect(apiError.message).toBe('Request failed with status 502');
      }
    });

    it('should handle error response with non-object error field when body is malformed', async () => {
      mockFetch = createMockFetch(400, { error: 'string-error' }) as ReturnType<typeof vi.fn>;
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: mockFetch as typeof globalThis.fetch,
      });

      try {
        await client.signIn({ email: 'a@b.com', password: 'p' });
      } catch (error) {
        const apiError = error as BastionApiError;
        expect(apiError.code).toBe('UNKNOWN_ERROR');
      }
    });

    it('should handle error response with missing code/message when error object is incomplete', async () => {
      mockFetch = createMockFetch(400, { error: { other: 'field' } }) as ReturnType<typeof vi.fn>;
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: mockFetch as typeof globalThis.fetch,
      });

      try {
        await client.signIn({ email: 'a@b.com', password: 'p' });
      } catch (error) {
        const apiError = error as BastionApiError;
        expect(apiError.code).toBe('UNKNOWN_ERROR');
        expect(apiError.message).toBe('Unknown error');
      }
    });

    it('should handle error response with error.error being null', async () => {
      mockFetch = createMockFetch(400, { error: null }) as ReturnType<typeof vi.fn>;
      client = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
        fetch: mockFetch as typeof globalThis.fetch,
      });

      try {
        await client.signIn({ email: 'a@b.com', password: 'p' });
      } catch (error) {
        const apiError = error as BastionApiError;
        expect(apiError.code).toBe('UNKNOWN_ERROR');
      }
    });
  });

  describe('globalThis.fetch fallback', () => {
    it('should use globalThis.fetch when no custom fetch is provided', () => {
      const originalFetch = globalThis.fetch;
      const mockGlobalFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(TOKEN_RESPONSE),
      });
      globalThis.fetch = mockGlobalFetch as typeof globalThis.fetch;

      const globalClient = createBastionClient({
        baseUrl: BASE_URL,
        tenantId: TENANT_ID,
      });

      void globalClient.signIn({ email: 'test@test.com', password: 'password123456' });
      expect(mockGlobalFetch).toHaveBeenCalled();

      globalThis.fetch = originalFetch;
    });
  });
});

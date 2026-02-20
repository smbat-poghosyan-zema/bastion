import type { ErrorResponse } from '@bastion/auth-types';

import { VITE_SAMPLE_API_URL } from '@/config/env';
import { useConfigStore } from '@/stores/config-store';

/** Structured API error with typed fields from the server error response. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number,
    public readonly details?: Array<{ field: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  /** Skip injecting the Authorization header (for public endpoints). */
  skipAuth?: boolean;
};

/** Getter for the current access/refresh tokens. Set by the auth store. */
let getTokens: () => { accessToken: string | null; refreshToken: string | null } = () => ({
  accessToken: null,
  refreshToken: null,
});

/** Setter for tokens after a refresh. Set by the auth store. */
let setTokens: (accessToken: string, refreshToken: string) => void = () => {};

/** Called when refresh fails — clears auth and redirects. Set by the auth store. */
let onAuthFailure: () => void = () => {};

/**
 * Register auth store callbacks so the API client can access tokens without circular imports.
 *
 * @param callbacks - Object containing getTokens, setTokens, and onAuthFailure handlers
 */
export function registerAuthCallbacks(callbacks: {
  getTokens: typeof getTokens;
  setTokens: typeof setTokens;
  onAuthFailure: typeof onAuthFailure;
}): void {
  getTokens = callbacks.getTokens;
  setTokens = callbacks.setTokens;
  onAuthFailure = callbacks.onAuthFailure;
}

/** Flag to suppress token refresh during logout. */
let isLoggingOut = false;

/**
 * Set the logging-out flag to prevent the refresh interceptor from firing during sign-out.
 *
 * @param value - Whether a logout is in progress
 */
export function setLoggingOut(value: boolean): void {
  isLoggingOut = value;
}

/** Promise lock: only one refresh request at a time. */
let refreshPromise: Promise<boolean> | null = null;

/**
 * Attempts to refresh the access token using the stored refresh token.
 * Deduplicates concurrent 401 refresh attempts via a shared promise.
 *
 * @returns Whether the refresh was successful
 */
async function attemptRefresh(): Promise<boolean> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const { refreshToken } = getTokens();
    if (!refreshToken) return false;

    try {
      const res = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(useConfigStore.getState().tenantId ? { 'x-tenant-id': useConfigStore.getState().tenantId } : {}),
        },
        body: JSON.stringify({ refreshToken }),
      });

      if (!res.ok) return false;

      const data = (await res.json()) as { accessToken: string; refreshToken?: string };
      setTokens(data.accessToken, data.refreshToken ?? refreshToken);
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Builds headers for an API request, including auth and tenant headers.
 *
 * @param options - Request options
 * @returns Constructed headers object
 */
function buildHeaders(options: RequestOptions): HeadersInit {
  const headers: Record<string, string> = {};

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const { tenantId } = useConfigStore.getState();
  if (tenantId) {
    headers['x-tenant-id'] = tenantId;
  }

  if (!options.skipAuth) {
    const { accessToken } = getTokens();
    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }
  }

  return headers;
}

/**
 * Parses an error response body into an ApiError.
 *
 * @param res - The fetch Response object
 * @returns An ApiError with structured error info
 */
async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as ErrorResponse;
    const e = body.error;
    return new ApiError(e.message, e.code, e.statusCode, e.details);
  } catch {
    return new ApiError(res.statusText || 'Request failed', 'UNKNOWN_ERROR', res.status);
  }
}

/**
 * Builds fetch init from request options.
 *
 * @param options - Request options with typed body
 * @returns Standard RequestInit for fetch
 */
function buildFetchInit(options: RequestOptions): RequestInit {
  const init: RequestInit = {
    headers: buildHeaders(options),
  };
  if (options.method) {
    init.method = options.method;
  }
  if (options.body) {
    init.body = JSON.stringify(options.body);
  }
  return init;
}

/**
 * Core request function with 401 interception and automatic token refresh.
 *
 * @param url - API path relative to base URL
 * @param options - Request options
 * @returns Parsed JSON response
 * @throws ApiError on HTTP errors
 */
async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const fullUrl = `${VITE_SAMPLE_API_URL}${url}`;

  const res = await fetch(fullUrl, buildFetchInit(options));

  if (res.status === 401 && !options.skipAuth && !isLoggingOut) {
    const refreshed = await attemptRefresh();
    if (refreshed) {
      const retryRes = await fetch(fullUrl, buildFetchInit(options));
      if (retryRes.ok) {
        if (retryRes.status === 204) {
          return undefined as T;
        }
        return retryRes.json() as Promise<T>;
      }
      throw await parseErrorResponse(retryRes);
    }
    onAuthFailure();
    throw await parseErrorResponse(res);
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

/** Typed fetch wrapper for the sample app API. */
export const apiClient = {
  /**
   * Send a GET request.
   *
   * @param url - API path
   * @param options - Request options
   * @returns Parsed response
   */
  get<T>(url: string, options?: RequestOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'GET' });
  },
  /**
   * Send a POST request.
   *
   * @param url - API path
   * @param body - Request body
   * @param options - Request options
   * @returns Parsed response
   */
  post<T>(url: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'POST', body });
  },
  /**
   * Send a PATCH request.
   *
   * @param url - API path
   * @param body - Request body
   * @param options - Request options
   * @returns Parsed response
   */
  patch<T>(url: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'PATCH', body });
  },
  /**
   * Send a DELETE request.
   *
   * @param url - API path
   * @param options - Request options
   * @returns Parsed response
   */
  del<T>(url: string, options?: RequestOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'DELETE' });
  },
};

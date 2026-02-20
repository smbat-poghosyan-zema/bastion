import type { ErrorResponse } from '@bastion/auth-types';

import { env } from '@/config/env';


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
  /** Skip injecting the Authorization header (for public auth endpoints). */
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

/** Register auth store callbacks so the API client can access tokens without circular imports. */
export function registerAuthCallbacks(callbacks: {
  getTokens: typeof getTokens;
  setTokens: typeof setTokens;
  onAuthFailure: typeof onAuthFailure;
}): void {
  getTokens = callbacks.getTokens;
  setTokens = callbacks.setTokens;
  onAuthFailure = callbacks.onAuthFailure;
}

/** Getter for the current tenant ID. Set by the tenant store. */
let getTenantId: () => string | null = () => null;

/** Register tenant store callback so the API client can access tenant ID without circular imports. */
export function registerTenantCallback(callback: { getTenantId: typeof getTenantId }): void {
  getTenantId = callback.getTenantId;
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

/** Deduplication: only one refresh request at a time. */
let refreshPromise: Promise<boolean> | null = null;

async function attemptRefresh(): Promise<boolean> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const { refreshToken } = getTokens();
    if (!refreshToken) return false;

    try {
      const res = await fetch(`${env.apiBaseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...((getTenantId() ?? env.tenantId) ? { 'x-tenant-id': (getTenantId() ?? env.tenantId) as string } : {}),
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

function buildHeaders(options: RequestOptions): HeadersInit {
  const headers: Record<string, string> = {};

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const tenantId = getTenantId() ?? env.tenantId;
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

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as ErrorResponse;
    const e = body.error;
    const statusCode = typeof e.statusCode === 'number' ? e.statusCode : res.status;
    return new ApiError(e.message, e.code, statusCode, e.details);
  } catch {
    return new ApiError(res.statusText || 'Request failed', 'UNKNOWN_ERROR', res.status);
  }
}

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

async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const fullUrl = `${env.apiBaseUrl}${url}`;

  const res = await fetch(fullUrl, buildFetchInit(options));

  if (res.status === 401 && !options.skipAuth && !isLoggingOut) {
    const refreshed = await attemptRefresh();
    if (refreshed) {
      const retryRes = await fetch(fullUrl, buildFetchInit(options));
      if (retryRes.ok) {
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

  // Handle 204 No Content
  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

/** Typed fetch wrapper for the Bastion API. */
export const apiClient = {
  /** GET request. */
  get<T>(url: string, options?: RequestOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'GET' });
  },
  /** POST request. */
  post<T>(url: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'POST', body });
  },
  /** PATCH request. */
  patch<T>(url: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'PATCH', body });
  },
  /** DELETE request. */
  del<T>(url: string, options?: RequestOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'DELETE' });
  },
};

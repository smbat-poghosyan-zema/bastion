import type { ClientApp, PaginatedResponse } from '@bastion/auth-types';

import { apiClient } from '@/lib/api-client';

/** Aggregated platform-wide statistics across all tenants. */
export interface PlatformStats {
  readonly totalUsers: number;
  readonly totalClients: number;
  readonly totalRoles: number;
  readonly totalSessions: number;
  readonly totalTenants: number;
}

/** A user record with cross-tenant context for platform admin views. */
export interface PlatformUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly status: string;
  readonly tenantId: string;
  readonly tenantName: string;
  readonly tenantSlug: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** A client record with cross-tenant context for platform admin views. */
export interface PlatformClient {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly tenantId: string;
  readonly tenantName: string;
  readonly tenantSlug: string;
  readonly createdAt: string;
}

/** Full client detail with tenant metadata, returned by the platform single-client endpoint. */
export interface PlatformClientDetail extends ClientApp {
  readonly tenantName: string | null;
  readonly tenantSlug: string | null;
}

const BASE = '/api/v1/admin/platform';

/** Platform-wide admin API service (platform admins only). */
export const platformApi = {
  /** Fetch aggregated platform statistics. */
  getPlatformStats(): Promise<{ data: PlatformStats }> {
    return apiClient.get<{ data: PlatformStats }>(`${BASE}/stats`);
  },

  /** List users across all tenants with pagination. */
  listPlatformUsers(page = 1, limit = 20): Promise<PaginatedResponse<PlatformUser>> {
    return apiClient.get<PaginatedResponse<PlatformUser>>(
      `${BASE}/users?page=${page}&limit=${limit}`,
    );
  },

  /** Get a single client by ID across all tenants (returns full client details with tenant metadata). */
  getPlatformClient(id: string): Promise<{ data: PlatformClientDetail }> {
    return apiClient.get<{ data: PlatformClientDetail }>(`${BASE}/clients/${id}`);
  },

  /** List clients across all tenants with pagination. */
  listPlatformClients(page = 1, limit = 20): Promise<PaginatedResponse<PlatformClient>> {
    return apiClient.get<PaginatedResponse<PlatformClient>>(
      `${BASE}/clients?page=${page}&limit=${limit}`,
    );
  },
};

import type {
  AdminCreateTenantRequest,
  AdminUpdateTenantRequest,
  PaginatedResponse,
  SingleItemResponse,
  Tenant,
} from '@bastion/auth-types';

import { apiClient } from '@/lib/api-client';


const BASE = '/api/v1/admin/tenants';

/** Admin tenants API service. */
export const tenantsApi = {
  /** List tenants with pagination. */
  listTenants(page = 1, limit = 20): Promise<PaginatedResponse<Tenant>> {
    return apiClient.get<PaginatedResponse<Tenant>>(`${BASE}?page=${page}&limit=${limit}`);
  },

  /** Create a new tenant. */
  createTenant(body: AdminCreateTenantRequest): Promise<SingleItemResponse<Tenant>> {
    return apiClient.post<SingleItemResponse<Tenant>>(BASE, body);
  },

  /** Get a tenant by ID. */
  getTenant(id: string): Promise<SingleItemResponse<Tenant>> {
    return apiClient.get<SingleItemResponse<Tenant>>(`${BASE}/${id}`);
  },

  /** Update a tenant by ID. */
  updateTenant(id: string, body: AdminUpdateTenantRequest): Promise<SingleItemResponse<Tenant>> {
    return apiClient.patch<SingleItemResponse<Tenant>>(`${BASE}/${id}`, body);
  },

  /** Delete a tenant. */
  deleteTenant(id: string): Promise<{ success: boolean }> {
    return apiClient.del<{ success: boolean }>(`${BASE}/${id}`);
  },
};

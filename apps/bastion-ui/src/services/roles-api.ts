import type { Role, SingleItemResponse } from '@bastion/auth-types';

import { apiClient } from '@/lib/api-client';


const BASE = '/api/v1/admin/roles';

/** Admin roles API service. */
export const rolesApi = {
  /** List all roles. */
  listRoles(): Promise<{ data: Role[] }> {
    return apiClient.get<{ data: Role[] }>(BASE);
  },

  /** Get a role by ID. */
  getRole(id: string): Promise<SingleItemResponse<Role>> {
    return apiClient.get<SingleItemResponse<Role>>(`${BASE}/${id}`);
  },

  /** Create a new role. */
  createRole(body: { name: string; description: string }): Promise<SingleItemResponse<Role>> {
    return apiClient.post<SingleItemResponse<Role>>(BASE, body);
  },

  /** Delete a role. */
  deleteRole(id: string): Promise<{ success: boolean }> {
    return apiClient.del<{ success: boolean }>(`${BASE}/${id}`);
  },

  /** Create a new permission. */
  createPermission(body: {
    name: string;
    description: string;
    resource: string;
    action: string;
  }): Promise<{ data: { id: string; name: string; description: string; resource: string; action: string } }> {
    return apiClient.post('/api/v1/admin/permissions', body);
  },
};

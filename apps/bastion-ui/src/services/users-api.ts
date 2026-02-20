import type {
  AdminCreateUserRequest,
  AdminUpdateUserRequest,
  PaginatedResponse,
  SingleItemResponse,
  User,
  Role,
} from '@bastion/auth-types';

import { apiClient } from '@/lib/api-client';


const BASE = '/api/v1/admin/users';

/** Admin users API service. */
export const usersApi = {
  /** List users with pagination. */
  listUsers(page = 1, limit = 20): Promise<PaginatedResponse<User>> {
    return apiClient.get<PaginatedResponse<User>>(`${BASE}?page=${page}&limit=${limit}`);
  },

  /** Get a single user by ID. */
  getUser(id: string): Promise<SingleItemResponse<User>> {
    return apiClient.get<SingleItemResponse<User>>(`${BASE}/${id}`);
  },

  /** Create a new user. */
  createUser(body: AdminCreateUserRequest): Promise<SingleItemResponse<User>> {
    return apiClient.post<SingleItemResponse<User>>(BASE, body);
  },

  /** Update an existing user. */
  updateUser(id: string, body: AdminUpdateUserRequest): Promise<SingleItemResponse<User>> {
    return apiClient.patch<SingleItemResponse<User>>(`${BASE}/${id}`, body);
  },

  /** Delete a user. */
  deleteUser(id: string): Promise<{ success: boolean }> {
    return apiClient.del<{ success: boolean }>(`${BASE}/${id}`);
  },

  /** Get roles assigned to a user. */
  getUserRoles(id: string): Promise<{ data: Role[] }> {
    return apiClient.get<{ data: Role[] }>(`${BASE}/${id}/roles`);
  },

  /** Assign a role to a user. */
  assignRole(userId: string, roleId: string): Promise<{ success: boolean }> {
    return apiClient.post<{ success: boolean }>('/api/v1/admin/roles/assign', { userId, roleId });
  },

  /** Remove a role from a user. */
  removeRole(userId: string, roleId: string): Promise<{ success: boolean }> {
    return apiClient.post<{ success: boolean }>('/api/v1/admin/roles/remove', { userId, roleId });
  },

  /** Promote a user to platform admin. */
  promoteToPlatformAdmin(userId: string): Promise<SingleItemResponse<User>> {
    return apiClient.post<SingleItemResponse<User>>(
      `${BASE}/${userId}/promote-platform-admin`,
      {},
    );
  },

  /** Demote a user from platform admin. */
  demotePlatformAdmin(userId: string): Promise<SingleItemResponse<User>> {
    return apiClient.post<SingleItemResponse<User>>(
      `${BASE}/${userId}/demote-platform-admin`,
      {},
    );
  },
};

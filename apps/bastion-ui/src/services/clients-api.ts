import type { AdminCreateClientRequest, ClientApp, SingleItemResponse } from '@bastion/auth-types';

import { apiClient } from '@/lib/api-client';


const BASE = '/api/v1/admin/clients';

/** Admin clients API service. */
export const clientsApi = {
  /** List all OAuth clients. */
  listClients(): Promise<{ data: ClientApp[] }> {
    return apiClient.get<{ data: ClientApp[] }>(BASE);
  },

  /** Get a client by ID. */
  getClient(id: string): Promise<SingleItemResponse<ClientApp>> {
    return apiClient.get<SingleItemResponse<ClientApp>>(`${BASE}/${id}`);
  },

  /** Create a new OAuth client. */
  createClient(body: AdminCreateClientRequest): Promise<SingleItemResponse<ClientApp>> {
    return apiClient.post<SingleItemResponse<ClientApp>>(BASE, body);
  },

  /** Delete a client. */
  deleteClient(id: string): Promise<{ success: boolean }> {
    return apiClient.del<{ success: boolean }>(`${BASE}/${id}`);
  },
};

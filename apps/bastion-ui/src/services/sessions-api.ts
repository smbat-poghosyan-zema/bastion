import type { Session } from '@bastion/auth-types';

import { apiClient } from '@/lib/api-client';


const BASE = '/api/v1/sessions';

/** Sessions API service for managing active sessions. */
export const sessionsApi = {
  /** List all sessions for the current user. */
  listSessions(): Promise<{ sessions: Session[] }> {
    return apiClient.get<{ sessions: Session[] }>(BASE);
  },

  /** Get a single session by ID. */
  getSession(sessionId: string): Promise<{ session: Session }> {
    return apiClient.get<{ session: Session }>(`${BASE}/${sessionId}`);
  },

  /** Revoke (destroy) a specific session. */
  revokeSession(sessionId: string): Promise<{ success: boolean }> {
    return apiClient.del<{ success: boolean }>(`${BASE}/${sessionId}`);
  },

  /** Revoke all sessions for the current user. */
  revokeAllSessions(): Promise<{ destroyed: number }> {
    return apiClient.del<{ destroyed: number }>(BASE);
  },
};

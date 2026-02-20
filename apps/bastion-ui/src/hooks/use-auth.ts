import { useAuthStore } from '@/stores/auth-store';

/** Convenience hook for accessing the auth store. */
export function useAuth() {
  return useAuthStore();
}

import { Navigate, Outlet } from 'react-router-dom';

import { useAuthStore } from '@/stores/auth-store';

/**
 * Route guard that redirects unauthenticated users to /sign-in.
 * Renders child routes via Outlet when authenticated.
 *
 * @returns The protected route component
 */
export function ProtectedRoute(): React.JSX.Element {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);

  if (isLoading) {
    return <div data-testid="auth-loading">Loading...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/sign-in" replace />;
  }

  return <Outlet />;
}

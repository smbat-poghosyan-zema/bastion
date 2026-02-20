import { Navigate, Outlet } from 'react-router-dom';

import { LoadingSpinner } from '@/components/shared/loading-spinner';
import { useAuth } from '@/hooks/use-auth';
import { useTenantStore } from '@/stores/tenant-store';

/** Route guard that redirects unauthenticated users to sign-in. */
export function ProtectedRoute() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const tenantLoading = useTenantStore((s) => s.isLoading);

  if (authLoading || (isAuthenticated && tenantLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingSpinner className="size-8" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/sign-in" replace />;
  }

  return <Outlet />;
}

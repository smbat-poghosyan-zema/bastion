import { ShieldX } from 'lucide-react';
import { Outlet } from 'react-router-dom';

import type { Permissions } from '@/hooks/use-permissions';

import { Button } from '@/components/ui/button';
import { usePermissions } from '@/hooks/use-permissions';

interface PermissionRouteProps {
  /** A predicate that receives the current permissions and returns whether the route is accessible. */
  readonly check: (permissions: Permissions) => boolean;
}

/**
 * Route guard that renders child routes when the permission check passes,
 * or an "Access Denied" fallback when it fails.
 * Client-side UX guard only — the server enforces authorization via OpenFGA.
 *
 * @param props - Permission check predicate
 * @returns Outlet if permitted, Access Denied fallback otherwise
 */
export function PermissionRoute({ check }: PermissionRouteProps) {
  const permissions = usePermissions();

  if (!check(permissions)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center" data-testid="access-denied">
        <ShieldX className="size-12 text-destructive" />
        <h2 className="text-xl font-semibold">Access Denied</h2>
        <p className="max-w-md text-muted-foreground">
          You do not have permission to access this page. Contact your administrator if you believe this is an error.
        </p>
        <Button variant="outline" onClick={() => window.history.back()}>
          Go Back
        </Button>
      </div>
    );
  }

  return <Outlet />;
}

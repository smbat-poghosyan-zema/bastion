import type { Permissions } from '@/hooks/use-permissions';
import type { ReactNode } from 'react';

import { usePermissions } from '@/hooks/use-permissions';

interface RequirePermissionProps {
  /** A predicate that receives the current permissions and returns whether the children should render. */
  readonly check: (permissions: Permissions) => boolean;
  /** Content to render when the permission check passes. */
  readonly children: ReactNode;
  /** Optional fallback content when the permission check fails. Defaults to rendering nothing. */
  readonly fallback?: ReactNode;
}

/**
 * Conditional render wrapper that shows children only when the permission check passes.
 * Client-side UX guard only — the server enforces authorization via OpenFGA.
 *
 * @param props - Permission check, children, and optional fallback
 * @returns Children if permitted, fallback otherwise
 */
export function RequirePermission({ check, children, fallback = null }: RequirePermissionProps) {
  const permissions = usePermissions();

  if (!check(permissions)) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}

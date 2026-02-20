import { Crown } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { useTenant } from '@/hooks/use-tenant';

/**
 * Badge that displays "Platform Admin" with a Crown icon when the
 * current user has platform admin privileges.
 *
 * @returns The badge element, or null if the user is not a platform admin.
 */
export function PlatformAdminBadge() {
  const { isPlatformAdmin } = useTenant();

  if (!isPlatformAdmin) {
    return null;
  }

  return (
    <Badge variant="secondary" className="gap-1" data-testid="platform-admin-badge">
      <Crown className="size-3" />
      <span className="hidden sm:inline">Platform Admin</span>
    </Badge>
  );
}

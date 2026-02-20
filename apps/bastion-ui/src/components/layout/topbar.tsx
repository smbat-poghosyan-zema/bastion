import { LogOut, Menu } from 'lucide-react';
import { useLocation } from 'react-router-dom';

import { PlatformAdminBadge } from '@/components/shared/platform-admin-badge';
import { TenantSwitcher } from '@/components/shared/tenant-switcher';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/hooks/use-auth';

/** Map route segments to human-readable breadcrumb labels. */
const SEGMENT_LABELS: Record<string, string> = {
  admin: 'Admin',
  dashboard: 'Dashboard',
  users: 'Users',
  tenants: 'Tenants',
  clients: 'Clients',
  roles: 'Roles',
  sessions: 'Sessions',
  settings: 'Settings',
  mfa: 'MFA',
  new: 'Create',
};

interface TopbarProps {
  onMenuClick: () => void;
}

/** Admin top navigation bar with breadcrumbs, theme toggle, and user menu. */
export function Topbar({ onMenuClick }: TopbarProps) {
  const { user, signOut } = useAuth();
  const location = useLocation();

  const segments = location.pathname.split('/').filter(Boolean);
  const breadcrumbs = segments.map((segment) => SEGMENT_LABELS[segment] ?? segment);

  const initials = user?.displayName
    ? user.displayName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : '??';

  return (
    <header className="flex h-14 items-center justify-between border-b bg-background px-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenuClick}>
          <Menu className="size-5" />
        </Button>
        <nav className="flex items-center gap-1 text-sm text-muted-foreground">
          {breadcrumbs.map((label, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <Separator orientation="vertical" className="mx-1 h-4" />}
              <span className={i === breadcrumbs.length - 1 ? 'text-foreground font-medium' : ''}>
                {label}
              </span>
            </span>
          ))}
        </nav>
      </div>

      <div className="flex items-center gap-2">
        <TenantSwitcher />
        <PlatformAdminBadge />
        <ThemeToggle />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="flex items-center gap-2 px-2">
              <Avatar className="size-7">
                <AvatarFallback className="text-xs">{initials}</AvatarFallback>
              </Avatar>
              <span className="hidden text-sm sm:inline">{user?.displayName ?? 'User'}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => void signOut()}>
              <LogOut className="mr-2 size-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

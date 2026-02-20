import {
  AppWindow,
  Building2,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  MonitorSmartphone,
  Rocket,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';

import type { LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { useTenant } from '@/hooks/use-tenant';
import { cn } from '@/lib/utils';

interface NavItem {
  readonly to: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

/** Nav items shown to all authenticated users. */
const TENANT_NAV_ITEMS: readonly NavItem[] = [
  { to: '/admin/getting-started', label: 'Getting Started', icon: Rocket },
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/clients', label: 'Clients', icon: AppWindow },
  { to: '/admin/roles', label: 'Roles', icon: Shield },
  { to: '/admin/sessions', label: 'Sessions', icon: MonitorSmartphone },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

/** Nav items shown only to platform admins. */
const PLATFORM_NAV_ITEMS: readonly NavItem[] = [
  { to: '/admin/tenants', label: 'Tenants', icon: Building2 },
];

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

/** Admin sidebar navigation with collapsible state and role-based sections. */
export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { isPlatformAdmin } = useTenant();

  return (
    <aside
      className={cn(
        'flex h-screen flex-col border-r bg-sidebar-background text-sidebar-foreground transition-all duration-200',
        collapsed ? 'w-16' : 'w-60',
      )}
    >
      <div className="flex h-14 items-center gap-2 border-b px-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Shield className="size-4" />
        </div>
        {!collapsed && <span className="font-semibold">Bastion</span>}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-2">
        <NavItems items={TENANT_NAV_ITEMS} collapsed={collapsed} />

        {isPlatformAdmin && (
          <>
            <Separator className="my-2" />
            {!collapsed && (
              <span
                className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                data-testid="platform-section-label"
              >
                Platform
              </span>
            )}
            <NavItems items={PLATFORM_NAV_ITEMS} collapsed={collapsed} />
          </>
        )}
      </nav>

      <div className="border-t p-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={onToggle}
          className="w-full justify-center"
        >
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
        </Button>
      </div>
    </aside>
  );
}

/** Renders a list of navigation items. */
function NavItems({ items, collapsed }: { items: readonly NavItem[]; collapsed: boolean }) {
  return (
    <>
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
              'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
              isActive
                ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                : 'text-sidebar-foreground',
              collapsed && 'justify-center px-2',
            )
          }
        >
          <Icon className="size-4 shrink-0" />
          {!collapsed && <span>{label}</span>}
        </NavLink>
      ))}
    </>
  );
}

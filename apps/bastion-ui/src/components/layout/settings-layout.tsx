import { NavLink, Outlet } from 'react-router-dom';

import { cn } from '@/lib/utils';

/** Settings sub-navigation tabs shown above settings pages. */
const SETTINGS_TABS = [
  { to: '/admin/settings/mfa', label: 'MFA' },
  { to: '/admin/settings/social', label: 'Connected Accounts' },
] as const;

/** Layout wrapper for settings pages with tab navigation. */
export function SettingsLayout() {
  return (
    <div className="space-y-6">
      <nav className="flex gap-1 border-b" data-testid="settings-tabs">
        {SETTINGS_TABS.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'border-b-2 px-4 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

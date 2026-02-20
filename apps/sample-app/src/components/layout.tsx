import { Link, Outlet } from 'react-router-dom';

import { useAuthStore } from '@/stores/auth-store';
import { useConfigStore } from '@/stores/config-store';

/**
 * Application shell with navigation bar and content outlet.
 *
 * @returns The layout component with nav and routed content
 */
export function Layout(): React.JSX.Element {
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const tenantId = useConfigStore((state) => state.tenantId);

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="border-b border-gray-200 bg-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-6">
            <span className="text-lg font-bold text-gray-900">Bastion Demo</span>
            {tenantId && (
              <span
                className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700"
                data-testid="tenant-chip"
              >
                {tenantId}
              </span>
            )}
            <Link
              to="/dashboard"
              className="text-sm font-medium text-gray-600 hover:text-gray-900"
            >
              Dashboard
            </Link>
            <Link
              to="/profile"
              className="text-sm font-medium text-gray-600 hover:text-gray-900"
            >
              Profile
            </Link>
          </div>
          <div className="flex items-center gap-4">
            {user?.email && (
              <span className="text-sm text-gray-500">{user.email}</span>
            )}
            <Link
              to="/setup"
              className="text-sm font-medium text-gray-500 hover:text-gray-700"
              data-testid="reconfigure-link"
            >
              Reconfigure
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
            >
              Sign Out
            </button>
          </div>
        </div>
      </nav>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}

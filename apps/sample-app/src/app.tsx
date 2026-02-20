import { Navigate, Route, Routes } from 'react-router-dom';

import { Layout } from '@/components/layout';
import { ProtectedRoute } from '@/components/protected-route';
import { DashboardPage } from '@/pages/dashboard';
import { ProfilePage } from '@/pages/profile';
import { SetupPage } from '@/pages/setup';
import { SignInPage } from '@/pages/sign-in';
import { SignUpPage } from '@/pages/sign-up';
import { useConfigStore } from '@/stores/config-store';

/**
 * Redirects to /setup when the app is not configured, otherwise to /dashboard.
 *
 * @returns A Navigate element to the appropriate route
 */
function RootRedirect(): React.JSX.Element {
  const isConfigured = useConfigStore((state) => state.isConfigured);

  if (!isConfigured) {
    return <Navigate to="/setup" replace />;
  }

  return <Navigate to="/dashboard" replace />;
}

/**
 * Root application component with client-side routing.
 *
 * @returns The rendered application with routes
 */
export function App(): React.JSX.Element {
  return (
    <Routes>
      <Route path="/setup" element={<SetupPage />} />
      <Route path="/sign-in" element={<SignInPage />} />
      <Route path="/sign-up" element={<SignUpPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
      </Route>
      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
}

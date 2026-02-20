import { QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';

import { AdminLayout } from '@/components/layout/admin-layout';
import { AuthLayout } from '@/components/layout/auth-layout';
import { PermissionRoute } from '@/components/layout/permission-route';
import { ProtectedRoute } from '@/components/layout/protected-route';
import { SettingsLayout } from '@/components/layout/settings-layout';
import { ErrorBoundary } from '@/components/shared/error-boundary';
import { queryClient } from '@/lib/query-client';
import { ClientCreatePage } from '@/pages/admin/clients/client-create';
import { ClientDetailPage } from '@/pages/admin/clients/client-detail';
import { ClientsListPage } from '@/pages/admin/clients/clients-list';
import { DashboardPage } from '@/pages/admin/dashboard';
import { GettingStartedPage } from '@/pages/admin/getting-started';
import { RoleCreatePage } from '@/pages/admin/roles/role-create';
import { RoleDetailPage } from '@/pages/admin/roles/role-detail';
import { RolesListPage } from '@/pages/admin/roles/roles-list';
import { SessionsListPage } from '@/pages/admin/sessions/sessions-list';
import { MfaSettingsPage } from '@/pages/admin/settings/mfa-settings';
import { SocialAccountsPage } from '@/pages/admin/settings/social-accounts';
import { TenantCreatePage } from '@/pages/admin/tenants/tenant-create';
import { TenantDetailPage } from '@/pages/admin/tenants/tenant-detail';
import { TenantsListPage } from '@/pages/admin/tenants/tenants-list';
import { UserCreatePage } from '@/pages/admin/users/user-create';
import { UserDetailPage } from '@/pages/admin/users/user-detail';
import { UsersListPage } from '@/pages/admin/users/users-list';
import { EmailVerifyPage } from '@/pages/auth/email-verify';
import { MfaChallengePage } from '@/pages/auth/mfa-challenge';
import { MfaEnrollPage } from '@/pages/auth/mfa-enroll';
import { PasswordResetConfirmPage } from '@/pages/auth/password-reset-confirm';
import { PasswordResetRequestPage } from '@/pages/auth/password-reset-request';
import { SignInPage } from '@/pages/auth/sign-in';
import { SignUpPage } from '@/pages/auth/sign-up';
import { SocialCallbackPage } from '@/pages/auth/social-callback';
import { NotFoundPage } from '@/pages/not-found';

const router = createBrowserRouter([
  {
    path: '/',
    element: <Navigate to="/admin/dashboard" replace />,
  },
  // Public auth routes
  {
    element: <AuthLayout />,
    children: [
      { path: '/sign-in', element: <SignInPage /> },
      { path: '/sign-up', element: <SignUpPage /> },
      { path: '/password-reset', element: <PasswordResetRequestPage /> },
      { path: '/password-reset/confirm', element: <PasswordResetConfirmPage /> },
      { path: '/verify-email', element: <EmailVerifyPage /> },
      { path: '/mfa/challenge', element: <MfaChallengePage /> },
      { path: '/auth/social/complete', element: <SocialCallbackPage /> },
    ],
  },
  // Protected MFA enrollment (requires auth)
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AuthLayout />,
        children: [{ path: '/mfa/enroll', element: <MfaEnrollPage /> }],
      },
    ],
  },
  // Protected admin routes
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { index: true, element: <Navigate to="/admin/dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'getting-started', element: <GettingStartedPage /> },
          { path: 'users', element: <UsersListPage /> },
          { path: 'users/new', element: <UserCreatePage /> },
          { path: 'users/:id', element: <UserDetailPage /> },
          {
            element: <PermissionRoute check={(p) => p.canManageTenants} />,
            children: [
              { path: 'tenants', element: <TenantsListPage /> },
              { path: 'tenants/new', element: <TenantCreatePage /> },
              { path: 'tenants/:id', element: <TenantDetailPage /> },
            ],
          },
          { path: 'clients', element: <ClientsListPage /> },
          { path: 'clients/new', element: <ClientCreatePage /> },
          { path: 'clients/:id', element: <ClientDetailPage /> },
          { path: 'roles', element: <RolesListPage /> },
          { path: 'roles/new', element: <RoleCreatePage /> },
          { path: 'roles/:id', element: <RoleDetailPage /> },
          { path: 'sessions', element: <SessionsListPage /> },
          {
            path: 'settings',
            element: <SettingsLayout />,
            children: [
              { index: true, element: <Navigate to="/admin/settings/mfa" replace /> },
              { path: 'mfa', element: <MfaSettingsPage /> },
              { path: 'social', element: <SocialAccountsPage /> },
            ],
          },
        ],
      },
    ],
  },
  // 404 catch-all
  { path: '*', element: <NotFoundPage /> },
]);

/** Root application component with providers and routing. */
export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster richColors position="top-right" />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

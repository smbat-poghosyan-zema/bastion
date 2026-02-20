import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { PermissionRoute } from '@/components/layout/permission-route';
import { useAuthStore } from '@/stores/auth-store';
import { useTenantStore } from '@/stores/tenant-store';

afterEach(() => {
  useAuthStore.getState().clearAuth();
  useTenantStore.getState().clear();
});

function renderWithRouter(
  check: (p: { isPlatformAdmin: boolean; canManageTenants: boolean }) => boolean,
) {
  const router = createMemoryRouter(
    [
      {
        element: <PermissionRoute check={check} />,
        children: [
          {
            path: '/admin/tenants',
            element: <div>Tenants Page</div>,
          },
        ],
      },
    ],
    { initialEntries: ['/admin/tenants'] },
  );

  return render(<RouterProvider router={router} />);
}

describe('PermissionRoute', () => {
  it('should render child routes when the check passes', () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    renderWithRouter((p) => p.isPlatformAdmin);

    expect(screen.getByText('Tenants Page')).toBeInTheDocument();
    expect(screen.queryByTestId('access-denied')).not.toBeInTheDocument();
  });

  it('should show Access Denied when the check fails', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    renderWithRouter((p) => p.isPlatformAdmin);

    expect(screen.queryByText('Tenants Page')).not.toBeInTheDocument();
    expect(screen.getByTestId('access-denied')).toBeInTheDocument();
    expect(screen.getByText('Access Denied')).toBeInTheDocument();
  });

  it('should display a descriptive message when access is denied', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    renderWithRouter((p) => p.canManageTenants);

    expect(
      screen.getByText(/You do not have permission to access this page/),
    ).toBeInTheDocument();
  });

  it('should render a Go Back button when access is denied', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    renderWithRouter((p) => p.isPlatformAdmin);

    expect(screen.getByRole('button', { name: 'Go Back' })).toBeInTheDocument();
  });
});

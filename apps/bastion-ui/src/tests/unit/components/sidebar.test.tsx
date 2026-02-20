import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Sidebar } from '@/components/layout/sidebar';
import { useTenantStore } from '@/stores/tenant-store';

afterEach(() => {
  useTenantStore.getState().clear();
  vi.restoreAllMocks();
});

function renderSidebar(collapsed = false) {
  const onToggle = vi.fn();

  const router = createMemoryRouter(
    [{ path: '/admin/dashboard', element: <Sidebar collapsed={collapsed} onToggle={onToggle} /> }],
    { initialEntries: ['/admin/dashboard'] },
  );

  return { ...render(<RouterProvider router={router} />), onToggle };
}

describe('Sidebar', () => {
  describe('tenant nav items', () => {
    it('should always show tenant-scoped nav items', () => {
      useTenantStore.setState({ isPlatformAdmin: false });

      renderSidebar();

      expect(screen.getByText('Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Users')).toBeInTheDocument();
      expect(screen.getByText('Clients')).toBeInTheDocument();
      expect(screen.getByText('Roles')).toBeInTheDocument();
      expect(screen.getByText('Sessions')).toBeInTheDocument();
      expect(screen.getByText('Settings')).toBeInTheDocument();
    });

    it('should not show Tenants link for non-admin users', () => {
      useTenantStore.setState({ isPlatformAdmin: false });

      renderSidebar();

      expect(screen.queryByText('Tenants')).not.toBeInTheDocument();
    });
  });

  describe('platform admin nav items', () => {
    it('should show Tenants link when user is a platform admin', () => {
      useTenantStore.setState({ isPlatformAdmin: true });

      renderSidebar();

      expect(screen.getByText('Tenants')).toBeInTheDocument();
    });

    it('should show Platform section label when expanded and user is platform admin', () => {
      useTenantStore.setState({ isPlatformAdmin: true });

      renderSidebar(false);

      expect(screen.getByTestId('platform-section-label')).toBeInTheDocument();
      expect(screen.getByText('Platform')).toBeInTheDocument();
    });

    it('should hide Platform section label when collapsed', () => {
      useTenantStore.setState({ isPlatformAdmin: true });

      renderSidebar(true);

      expect(screen.queryByTestId('platform-section-label')).not.toBeInTheDocument();
    });

    it('should not show Platform section when user is not a platform admin', () => {
      useTenantStore.setState({ isPlatformAdmin: false });

      renderSidebar();

      expect(screen.queryByTestId('platform-section-label')).not.toBeInTheDocument();
      expect(screen.queryByText('Tenants')).not.toBeInTheDocument();
    });
  });

  describe('collapsed state', () => {
    it('should hide labels when collapsed', () => {
      useTenantStore.setState({ isPlatformAdmin: false });

      renderSidebar(true);

      expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
      expect(screen.queryByText('Users')).not.toBeInTheDocument();
      expect(screen.queryByText('Bastion')).not.toBeInTheDocument();
    });

    it('should show labels when expanded', () => {
      useTenantStore.setState({ isPlatformAdmin: false });

      renderSidebar(false);

      expect(screen.getByText('Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Bastion')).toBeInTheDocument();
    });
  });
});

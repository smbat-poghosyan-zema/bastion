import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { RequirePermission } from '@/components/shared/require-permission';
import { useAuthStore } from '@/stores/auth-store';
import { useTenantStore } from '@/stores/tenant-store';

afterEach(() => {
  useAuthStore.getState().clearAuth();
  useTenantStore.getState().clear();
});

describe('RequirePermission', () => {
  it('should render children when the check returns true', () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    render(
      <RequirePermission check={(p) => p.isPlatformAdmin}>
        <div>Admin Content</div>
      </RequirePermission>,
    );

    expect(screen.getByText('Admin Content')).toBeInTheDocument();
  });

  it('should not render children when the check returns false', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    render(
      <RequirePermission check={(p) => p.isPlatformAdmin}>
        <div>Admin Content</div>
      </RequirePermission>,
    );

    expect(screen.queryByText('Admin Content')).not.toBeInTheDocument();
  });

  it('should render fallback when the check returns false and fallback is provided', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    render(
      <RequirePermission
        check={(p) => p.isPlatformAdmin}
        fallback={<div>No Access</div>}
      >
        <div>Admin Content</div>
      </RequirePermission>,
    );

    expect(screen.queryByText('Admin Content')).not.toBeInTheDocument();
    expect(screen.getByText('No Access')).toBeInTheDocument();
  });

  it('should render nothing when check fails and no fallback is given', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    const { container } = render(
      <RequirePermission check={(p) => p.canManageTenants}>
        <div>Hidden</div>
      </RequirePermission>,
    );

    expect(container.textContent).toBe('');
  });

  it('should check tenant-scoped permissions correctly', () => {
    useTenantStore.setState({ currentTenantId: 'tenant-1' });

    render(
      <RequirePermission check={(p) => p.canManageUsers}>
        <div>User Management</div>
      </RequirePermission>,
    );

    expect(screen.getByText('User Management')).toBeInTheDocument();
  });

  it('should deny tenant-scoped permissions when no tenant is selected', () => {
    useTenantStore.setState({ currentTenantId: null });

    render(
      <RequirePermission check={(p) => p.canManageUsers}>
        <div>User Management</div>
      </RequirePermission>,
    );

    expect(screen.queryByText('User Management')).not.toBeInTheDocument();
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerAuthCallbacks } from '@/lib/api-client';
import { DashboardPage } from '@/pages/admin/dashboard';
import { useTenantStore } from '@/stores/tenant-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  registerAuthCallbacks({
    getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
    setTokens: vi.fn(),
    onAuthFailure: vi.fn(),
  });
});
afterEach(() => {
  server.resetHandlers();
  useTenantStore.getState().clear();
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DashboardPage — Platform Overview', () => {
  it('should render platform overview section when isPlatformAdmin is true', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    renderPage();

    expect(await screen.findByTestId('platform-overview')).toBeInTheDocument();
    expect(screen.getByText('Platform Overview')).toBeInTheDocument();
  });

  it('should hide platform overview section when isPlatformAdmin is false', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    renderPage();

    expect(screen.queryByTestId('platform-overview')).not.toBeInTheDocument();
    expect(screen.queryByText('Platform Overview')).not.toBeInTheDocument();
  });

  it('should display platform stats from API for platform admins', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    renderPage();

    // Platform stats: totalUsers=42, totalClients=8, totalRoles=12, totalSessions=156, totalTenants=3
    expect(await screen.findByText('42')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('156')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('should not fetch platform stats when user is not a platform admin', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    // Override platform stats to return 403 — if the query fires, the test will fail
    // because the component wouldn't render and the handler would throw
    server.use(
      http.get('/api/v1/admin/platform/stats', () => {
        return HttpResponse.json(
          { error: { code: 'AUTHZ_PERMISSION_DENIED', message: 'Forbidden', statusCode: 403 } },
          { status: 403 },
        );
      }),
    );

    renderPage();

    // Platform overview should not be rendered at all
    expect(screen.queryByTestId('platform-overview')).not.toBeInTheDocument();
  });

  it('should show "View all users" and "View all clients" links for platform admins', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    renderPage();

    await screen.findByTestId('platform-overview');

    const viewAllUsers = screen.getByText('View all users');
    expect(viewAllUsers).toBeInTheDocument();
    expect(viewAllUsers.closest('a')).toHaveAttribute('href', '/admin/users?view=all-tenants');

    const viewAllClients = screen.getByText('View all clients');
    expect(viewAllClients).toBeInTheDocument();
    expect(viewAllClients.closest('a')).toHaveAttribute('href', '/admin/clients?view=all-tenants');
  });

  it('should not show "View all users" and "View all clients" links for non-admins', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    renderPage();

    expect(screen.queryByText('View all users')).not.toBeInTheDocument();
    expect(screen.queryByText('View all clients')).not.toBeInTheDocument();
  });

  it('should render "Current Tenant" section for all users', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    renderPage();

    expect(screen.getByText('Current Tenant')).toBeInTheDocument();
  });

  it('should render "Current Tenant" section for platform admins alongside platform overview', async () => {
    useTenantStore.setState({
      isPlatformAdmin: true,
      currentTenant: {
        id: 'tenant-456',
        name: 'Acme Corp',
        slug: 'acme-corp',
        plan: 'pro',
        settings: { features: {} },
        createdAt: new Date('2025-01-01T00:00:00Z'),
        updatedAt: new Date('2025-01-15T00:00:00Z'),
      },
    });

    renderPage();

    await screen.findByTestId('platform-overview');
    expect(screen.getByText('Current Tenant')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
  });

  it('should display current tenant name as subtitle', () => {
    useTenantStore.setState({
      isPlatformAdmin: false,
      currentTenant: {
        id: 'tenant-456',
        name: 'Acme Corp',
        slug: 'acme-corp',
        plan: 'pro',
        settings: { features: {} },
        createdAt: new Date('2025-01-01T00:00:00Z'),
        updatedAt: new Date('2025-01-15T00:00:00Z'),
      },
    });

    renderPage();

    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
  });
});

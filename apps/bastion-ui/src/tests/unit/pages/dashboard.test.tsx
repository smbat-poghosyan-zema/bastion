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

describe('DashboardPage', () => {
  it('should render page header', () => {
    renderPage();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Overview of your Bastion instance.')).toBeInTheDocument();
  });

  it('should render all stat card titles', () => {
    renderPage();
    expect(screen.getByText('Total Users')).toBeInTheDocument();
    expect(screen.getByText('Total Clients')).toBeInTheDocument();
    expect(screen.getByText('Total Roles')).toBeInTheDocument();
    expect(screen.getByText('Active Sessions')).toBeInTheDocument();
  });

  it('should display stat counts from API', async () => {
    renderPage();
    // All APIs return 2 items each, so we expect multiple "2" elements
    const counts = await screen.findAllByText('2');
    expect(counts.length).toBeGreaterThanOrEqual(1);
  });

  describe('permission-based rendering', () => {
    it('should show Total Tenants card when user is platform admin', async () => {
      useTenantStore.setState({ isPlatformAdmin: true });

      renderPage();

      const tenantCards = screen.getAllByText('Total Tenants');
      expect(tenantCards.length).toBeGreaterThanOrEqual(1);
    });

    it('should not show Total Tenants card when user is not platform admin', () => {
      useTenantStore.setState({ isPlatformAdmin: false });

      renderPage();

      expect(screen.queryByText('Total Tenants')).not.toBeInTheDocument();
    });

    it('should always show Quick Actions section', () => {
      renderPage();

      expect(screen.getByText('Quick Actions')).toBeInTheDocument();
      expect(screen.getByTestId('quick-actions')).toBeInTheDocument();
    });

    it('should show tenant quick actions for all users', () => {
      useTenantStore.setState({ isPlatformAdmin: false });

      renderPage();

      expect(screen.getByText('Add User')).toBeInTheDocument();
      expect(screen.getByText('Add Client')).toBeInTheDocument();
      expect(screen.getByText('Add Role')).toBeInTheDocument();
      expect(screen.getByText('MFA Settings')).toBeInTheDocument();
    });

    it('should show Add Tenant quick action for platform admins', () => {
      useTenantStore.setState({ isPlatformAdmin: true });

      renderPage();

      expect(screen.getByText('Add Tenant')).toBeInTheDocument();
    });

    it('should not show Add Tenant quick action for non-admins', () => {
      useTenantStore.setState({ isPlatformAdmin: false });

      renderPage();

      expect(screen.queryByText('Add Tenant')).not.toBeInTheDocument();
    });
  });

  describe('permission denied handling', () => {
    it('should show dash for stat cards when API returns 403', async () => {
      const forbidden = () =>
        HttpResponse.json(
          { error: { code: 'AUTHZ_PERMISSION_DENIED', message: 'Forbidden', statusCode: 403 } },
          { status: 403 },
        );

      server.use(
        http.get('/api/v1/admin/users', forbidden),
        http.get('/api/v1/admin/clients', forbidden),
        http.get('/api/v1/admin/roles', forbidden),
      );

      renderPage();

      const dashes = await screen.findAllByTitle('Insufficient permissions');
      expect(dashes).toHaveLength(3);
    });

    it('should hide welcome banner when clients endpoint returns 403', async () => {
      server.use(
        http.get('/api/v1/admin/clients', () =>
          HttpResponse.json(
            { error: { code: 'AUTHZ_PERMISSION_DENIED', message: 'Forbidden', statusCode: 403 } },
            { status: 403 },
          ),
        ),
      );

      renderPage();

      await screen.findByTitle('Insufficient permissions');
      expect(screen.queryByTestId('welcome-banner')).not.toBeInTheDocument();
    });
  });
});

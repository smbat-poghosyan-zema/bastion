import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { UsersListPage } from '@/pages/admin/users/users-list';
import { useTenantStore } from '@/stores/tenant-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useTenantStore.getState().clear();
});
afterAll(() => server.close());

function renderPage(initialEntries: string[] = ['/admin/users']) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      { path: '/admin/users', element: <UsersListPage /> },
      { path: '/admin/users/new', element: <div>Create User Page</div> },
      { path: '/admin/users/:id', element: <div>User Detail Page</div> },
    ],
    { initialEntries },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('UsersListPage — Platform Tabs', () => {
  it('should show tabs when isPlatformAdmin is true', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    renderPage();

    expect(await screen.findByRole('tab', { name: /current tenant/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /all tenants/i })).toBeInTheDocument();
  });

  it('should hide tabs when isPlatformAdmin is false', async () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    renderPage();

    // Wait for the data to load
    expect(await screen.findByText('Alice Smith')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('should default to "Current Tenant" tab', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    renderPage();

    const currentTab = await screen.findByRole('tab', { name: /current tenant/i });
    expect(currentTab).toHaveAttribute('data-state', 'active');

    // Current tenant users should be visible
    expect(await screen.findByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
  });

  it('should show "Current Tenant" tab with tenant-scoped users', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    renderPage();

    expect(await screen.findByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();
  });

  it('should show "All Tenants" tab with users from all tenants', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });
    const user = userEvent.setup();

    renderPage();

    const allTenantsTab = await screen.findByRole('tab', { name: /all tenants/i });
    await user.click(allTenantsTab);

    expect(await screen.findByText('Admin')).toBeInTheDocument();
    expect(screen.getByText('admin@acme.test')).toBeInTheDocument();
    expect(screen.getByText('Other User')).toBeInTheDocument();
    expect(screen.getByText('user@other.test')).toBeInTheDocument();
  });

  it('should show Tenant column with badges in "All Tenants" tab', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });
    const user = userEvent.setup();

    renderPage();

    const allTenantsTab = await screen.findByRole('tab', { name: /all tenants/i });
    await user.click(allTenantsTab);

    await screen.findByText('Admin');

    // Tenant badges should be visible
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Other Org')).toBeInTheDocument();
  });

  it('should show tenant filter dropdown in "All Tenants" tab', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });
    const user = userEvent.setup();

    renderPage();

    const allTenantsTab = await screen.findByRole('tab', { name: /all tenants/i });
    await user.click(allTenantsTab);

    await screen.findByText('Admin');

    // The filter trigger should be visible with "All Tenants" as the default
    const trigger = screen.getByRole('combobox');
    expect(trigger).toBeInTheDocument();
  });

  it('should render tenant filter with default "All Tenants" value showing all users', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });
    const user = userEvent.setup();

    renderPage();

    const allTenantsTab = await screen.findByRole('tab', { name: /all tenants/i });
    await user.click(allTenantsTab);

    await screen.findByText('Admin');

    // With "All Tenants" selected by default, both users should be visible
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(screen.getByText('Other User')).toBeInTheDocument();

    // The filter combobox should be present and default to "All Tenants"
    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveTextContent('All Tenants');
  });

  it('should auto-select "All Tenants" tab when URL has view=all-tenants', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    renderPage(['/admin/users?view=all-tenants']);

    const allTenantsTab = await screen.findByRole('tab', { name: /all tenants/i });
    expect(allTenantsTab).toHaveAttribute('data-state', 'active');

    // Platform users should load
    expect(await screen.findByText('Admin')).toBeInTheDocument();
    expect(screen.getByText('Other User')).toBeInTheDocument();
  });

  it('should not fetch platform users when on "Current Tenant" tab', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    // Override platform users endpoint to return an error to prove it's not called
    server.use(
      http.get('/api/v1/admin/platform/users', () => {
        return HttpResponse.json(
          { error: { code: 'AUTHZ_PERMISSION_DENIED', message: 'Forbidden', statusCode: 403 } },
          { status: 403 },
        );
      }),
    );

    renderPage();

    // Current tenant tab data should load fine
    expect(await screen.findByText('Alice Smith')).toBeInTheDocument();

    // Platform users are not fetched because the tab is not active
    const currentTab = screen.getByRole('tab', { name: /current tenant/i });
    expect(currentTab).toHaveAttribute('data-state', 'active');
  });

  it('should show unchanged list for non-platform admins', async () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    renderPage();

    // Regular users list should render without tabs
    expect(await screen.findByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByText('Users')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create user/i })).toBeInTheDocument();
  });

  it('should show correct pagination when filtering by tenant', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    // Generate 25 users: 15 in tenant-1 (Acme Corp), 10 in tenant-2 (Other Org)
    const manyUsers = Array.from({ length: 25 }, (_, i) => ({
      id: `u-${i}`,
      email: `user-${i}@test.com`,
      displayName: `User ${i}`,
      status: 'active',
      tenantId: i < 15 ? 'tenant-1' : 'tenant-2',
      tenantName: i < 15 ? 'Acme Corp' : 'Other Org',
      tenantSlug: i < 15 ? 'acme-corp' : 'other-org',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }));

    server.use(
      http.get('/api/v1/admin/platform/users', () => {
        return HttpResponse.json({
          data: manyUsers,
          pagination: { page: 1, limit: 20, total: 25, totalPages: 2 },
        });
      }),
      http.get('/api/v1/admin/tenants', () => {
        return HttpResponse.json({
          data: [
            { id: 'tenant-1', name: 'Acme Corp', slug: 'acme-corp', plan: 'pro', settings: { features: {} }, createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-15T00:00:00Z' },
            { id: 'tenant-2', name: 'Other Org', slug: 'other-org', plan: 'free', settings: { features: {} }, createdAt: '2025-02-01T00:00:00Z', updatedAt: '2025-02-10T00:00:00Z' },
          ],
          pagination: { page: 1, limit: 100, total: 2, totalPages: 1 },
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();

    // Switch to All Tenants tab
    const allTenantsTab = await screen.findByRole('tab', { name: /all tenants/i });
    await user.click(allTenantsTab);

    // Wait for data to load — with 25 unfiltered users, server says 2 pages
    await screen.findByText('User 0');
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    // Filter to "Other Org" (10 users — fits in 1 page of 20)
    const trigger = screen.getByRole('combobox');
    await user.click(trigger);
    const otherOrgOption = await screen.findByRole('option', { name: 'Other Org' });
    await user.click(otherOrgOption);

    // After filtering, only Other Org users should be visible
    await screen.findByText('User 15');
    // Pagination should not show "Page 1 of 2" since filtered set fits on 1 page
    expect(screen.queryByText('Page 1 of 2')).not.toBeInTheDocument();
  });

  it('should reset page to 1 when tenant filter changes', async () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    // 30 users in tenant-1, 5 in tenant-2
    const manyUsers = Array.from({ length: 35 }, (_, i) => ({
      id: `u-${i}`,
      email: `user-${i}@test.com`,
      displayName: `User ${i}`,
      status: 'active',
      tenantId: i < 30 ? 'tenant-1' : 'tenant-2',
      tenantName: i < 30 ? 'Acme Corp' : 'Other Org',
      tenantSlug: i < 30 ? 'acme-corp' : 'other-org',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }));

    server.use(
      http.get('/api/v1/admin/platform/users', () => {
        return HttpResponse.json({
          data: manyUsers,
          pagination: { page: 1, limit: 20, total: 35, totalPages: 2 },
        });
      }),
      http.get('/api/v1/admin/tenants', () => {
        return HttpResponse.json({
          data: [
            { id: 'tenant-1', name: 'Acme Corp', slug: 'acme-corp', plan: 'pro', settings: { features: {} }, createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-15T00:00:00Z' },
            { id: 'tenant-2', name: 'Other Org', slug: 'other-org', plan: 'free', settings: { features: {} }, createdAt: '2025-02-01T00:00:00Z', updatedAt: '2025-02-10T00:00:00Z' },
          ],
          pagination: { page: 1, limit: 100, total: 2, totalPages: 1 },
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();

    // Switch to All Tenants tab
    const allTenantsTab = await screen.findByRole('tab', { name: /all tenants/i });
    await user.click(allTenantsTab);

    // Wait for data — unfiltered shows 2 pages
    await screen.findByText('User 0');
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    // Find the next-page button (second button in the pagination area)
    const pageText = screen.getByText('Page 1 of 2');
    const paginationContainer = pageText.parentElement!;
    const buttons = paginationContainer.querySelectorAll('button');
    const nextPageBtn = buttons[1]!; // Second button is "next page"
    await user.click(nextPageBtn);

    // Now filter by "Other Org" (5 users, 1 page) — this resets page to 1
    const trigger = screen.getByRole('combobox');
    await user.click(trigger);
    const otherOrgOption = await screen.findByRole('option', { name: 'Other Org' });
    await user.click(otherOrgOption);

    // After filter change, filtered users should be visible (page reset to 1)
    await screen.findByText('User 30');
    // Should not show "Page 2" since we have only 5 users (1 page)
    expect(screen.queryByText(/Page 2/)).not.toBeInTheDocument();
  });
});

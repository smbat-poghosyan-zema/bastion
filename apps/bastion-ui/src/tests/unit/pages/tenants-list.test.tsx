import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { TenantsListPage } from '@/pages/admin/tenants/tenants-list';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      { path: '/admin/tenants', element: <TenantsListPage /> },
      { path: '/admin/tenants/new', element: <div>Create Tenant Page</div> },
      { path: '/admin/tenants/:id', element: <div>Tenant Detail Page</div> },
    ],
    { initialEntries: ['/admin/tenants'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('TenantsListPage', () => {
  it('should render page header and create tenant button', async () => {
    renderPage();
    expect(await screen.findByText('Tenants')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create tenant/i })).toBeInTheDocument();
  });

  it('should render tenant data in the table', async () => {
    renderPage();
    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('acme-corp')).toBeInTheDocument();
    expect(screen.getByText('pro')).toBeInTheDocument();
    expect(screen.getByText('Beta Inc')).toBeInTheDocument();
    expect(screen.getByText('beta-inc')).toBeInTheDocument();
  });

  it('should render tenant ID column', async () => {
    renderPage();
    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('tenant-456')).toBeInTheDocument();
    expect(screen.getByText('tenant-789')).toBeInTheDocument();
  });

  it('should show empty message when no tenants exist', async () => {
    server.use(
      http.get('/api/v1/admin/tenants', () => {
        return HttpResponse.json({
          data: [],
          pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
        });
      }),
    );

    renderPage();
    expect(await screen.findByText('No tenants found.')).toBeInTheDocument();
  });

  it('should navigate to create tenant page when button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Tenants');
    await user.click(screen.getByRole('button', { name: /create tenant/i }));
    expect(await screen.findByText('Create Tenant Page')).toBeInTheDocument();
  });
});

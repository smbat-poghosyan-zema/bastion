import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { TenantCreatePage } from '@/pages/admin/tenants/tenant-create';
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
      { path: '/admin/tenants/new', element: <TenantCreatePage /> },
      { path: '/admin/tenants', element: <div>Tenants List Page</div> },
      { path: '/admin/tenants/:id', element: <div>Tenant Detail Page</div> },
    ],
    { initialEntries: ['/admin/tenants/new'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('TenantCreatePage', () => {
  it('should render page header', () => {
    renderPage();
    expect(screen.getByText('Create Tenant')).toBeInTheDocument();
    expect(screen.getByText('Add a new tenant to the platform.')).toBeInTheDocument();
  });

  it('should render back button', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
  });

  it('should navigate back to tenants list when back button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByText('Tenants List Page')).toBeInTheDocument();
  });

  it('should render tenant form', () => {
    renderPage();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Slug')).toBeInTheDocument();
    expect(screen.getByLabelText('Plan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create tenant/i })).toBeInTheDocument();
  });

  it('should auto-generate slug from name', async () => {
    const user = userEvent.setup();
    renderPage();

    const nameInput = screen.getByLabelText('Name');
    const slugInput = screen.getByLabelText('Slug');

    await user.type(nameInput, 'Acme Corporation');

    // Slug should be auto-generated
    await waitFor(() => {
      expect(slugInput).toHaveValue('acme-corporation');
    });
  });

  it('should show validation error for empty name', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /create tenant/i }));

    expect(await screen.findByText('Name is required')).toBeInTheDocument();
  });
});

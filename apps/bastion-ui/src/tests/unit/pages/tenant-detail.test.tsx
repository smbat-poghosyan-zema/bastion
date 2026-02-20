import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { TenantDetailPage } from '@/pages/admin/tenants/tenant-detail';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage(tenantId = 'tenant-456') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      { path: '/admin/tenants/:id', element: <TenantDetailPage /> },
      { path: '/admin/tenants', element: <div>Tenants List Page</div> },
    ],
    { initialEntries: [`/admin/tenants/${tenantId}`] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('TenantDetailPage', () => {
  it('should show loading spinner while fetching tenant', () => {
    renderPage();
    expect(document.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('should render tenant name and slug in header', async () => {
    renderPage();
    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('acme-corp')).toBeInTheDocument();
  });

  it('should render back button', async () => {
    renderPage();
    await screen.findByText('Acme Corp');
    expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
  });

  it('should navigate back to tenants list when back button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Acme Corp');
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByText('Tenants List Page')).toBeInTheDocument();
  });

  it('should render details and integration guide tabs', async () => {
    renderPage();
    await screen.findByText('Acme Corp');
    expect(screen.getByRole('tab', { name: /details/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /integration guide/i })).toBeInTheDocument();
  });

  it('should render edit form with pre-filled name field on details tab', async () => {
    renderPage();
    await screen.findByText('Acme Corp');
    expect(screen.getByLabelText('Name')).toHaveValue('Acme Corp');
  });

  it('should render save changes button on details tab', async () => {
    renderPage();
    await screen.findByText('Acme Corp');
    expect(screen.getByRole('button', { name: /save changes/i })).toBeInTheDocument();
  });

  it('should show integration guide when tab is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Acme Corp');
    await user.click(screen.getByRole('tab', { name: /integration guide/i }));
    expect(await screen.findByText('Tenant ID')).toBeInTheDocument();
    expect(screen.getByText('Quick Start')).toBeInTheDocument();
  });

  it('should display tenant ID in integration guide tab', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Acme Corp');
    await user.click(screen.getByRole('tab', { name: /integration guide/i }));
    expect(await screen.findByText('tenant-456')).toBeInTheDocument();
  });

  it('should display SDK code snippets in integration guide', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Acme Corp');
    await user.click(screen.getByRole('tab', { name: /integration guide/i }));
    expect(await screen.findByText(/1\. Install the SDK/)).toBeInTheDocument();
    expect(screen.getByText(/2\. Initialize the client/)).toBeInTheDocument();
    expect(screen.getByText(/3\. Authenticate users/)).toBeInTheDocument();
  });

  it('should render delete button', async () => {
    renderPage();
    await screen.findByText('Acme Corp');
    expect(screen.getByRole('button', { name: /delete tenant/i })).toBeInTheDocument();
  });

  it('should show confirm dialog when delete button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Acme Corp');
    await user.click(screen.getByRole('button', { name: /delete tenant/i }));
    expect(await screen.findByText('Delete tenant?')).toBeInTheDocument();
    expect(screen.getByText(/this action cannot be undone/i)).toBeInTheDocument();
  });
});

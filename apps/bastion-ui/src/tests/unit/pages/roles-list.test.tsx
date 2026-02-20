import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { RolesListPage } from '@/pages/admin/roles/roles-list';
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
      { path: '/admin/roles', element: <RolesListPage /> },
      { path: '/admin/roles/new', element: <div>Create Role Page</div> },
      { path: '/admin/roles/:id', element: <div>Role Detail Page</div> },
    ],
    { initialEntries: ['/admin/roles'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('RolesListPage', () => {
  it('should render page header and create role button', async () => {
    renderPage();
    expect(await screen.findByText('Roles')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create role/i })).toBeInTheDocument();
  });

  it('should render role rows from API response', async () => {
    renderPage();
    expect(await screen.findByText('admin')).toBeInTheDocument();
    expect(screen.getByText('Full administrator access')).toBeInTheDocument();
    expect(screen.getByText('viewer')).toBeInTheDocument();
    expect(screen.getByText('Read-only access')).toBeInTheDocument();
  });

  it('should navigate to create role page when button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('admin');
    await user.click(screen.getByRole('button', { name: /create role/i }));
    expect(await screen.findByText('Create Role Page')).toBeInTheDocument();
  });
});

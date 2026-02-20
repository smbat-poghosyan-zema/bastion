import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { RoleCreatePage } from '@/pages/admin/roles/role-create';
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
      { path: '/admin/roles/new', element: <RoleCreatePage /> },
      { path: '/admin/roles', element: <div>Roles List Page</div> },
      { path: '/admin/roles/:id', element: <div>Role Detail Page</div> },
    ],
    { initialEntries: ['/admin/roles/new'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('RoleCreatePage', () => {
  it('should render page header', () => {
    renderPage();
    expect(screen.getByText('Create Role')).toBeInTheDocument();
    expect(screen.getByText('Define a new role.')).toBeInTheDocument();
  });

  it('should render back button', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
  });

  it('should navigate back to roles list when back button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByText('Roles List Page')).toBeInTheDocument();
  });

  it('should render role form', () => {
    renderPage();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create role/i })).toBeInTheDocument();
  });

  it('should submit form and navigate to role detail page on success', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Name'), 'editor');
    await user.type(screen.getByLabelText('Description'), 'Can edit content');
    await user.click(screen.getByRole('button', { name: /create role/i }));

    await waitFor(() => {
      expect(screen.getByText('Role Detail Page')).toBeInTheDocument();
    });
  });

  it('should show validation error for empty name', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /create role/i }));

    expect(await screen.findByText('Name is required')).toBeInTheDocument();
  });
});

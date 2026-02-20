import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { UsersListPage } from '@/pages/admin/users/users-list';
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
      { path: '/admin/users', element: <UsersListPage /> },
      { path: '/admin/users/new', element: <div>Create User Page</div> },
      { path: '/admin/users/:id', element: <div>User Detail Page</div> },
    ],
    { initialEntries: ['/admin/users'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('UsersListPage', () => {
  it('should render page header and create user button', async () => {
    renderPage();
    expect(await screen.findByText('Users')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create user/i })).toBeInTheDocument();
  });

  it('should render user rows from API response', async () => {
    renderPage();
    expect(await screen.findByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();
  });

  it('should render status badges', async () => {
    renderPage();
    expect(await screen.findByText('active')).toBeInTheDocument();
    expect(screen.getByText('inactive')).toBeInTheDocument();
  });

  it('should show empty state when no users exist', async () => {
    server.use(
      http.get('/api/v1/admin/users', () => {
        return HttpResponse.json({
          data: [],
          pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
        });
      }),
    );
    renderPage();
    expect(await screen.findByText('No users found.')).toBeInTheDocument();
  });

  it('should render pagination info when there are multiple pages', async () => {
    server.use(
      http.get('/api/v1/admin/users', () => {
        return HttpResponse.json({
          data: [
            {
              id: 'user-001',
              email: 'alice@example.com',
              emailVerified: true,
              displayName: 'Alice Smith',
              avatarUrl: null,
              status: 'active',
              tenantId: 'tenant-456',
              metadata: {},
              createdAt: '2025-01-15T10:00:00Z',
              updatedAt: '2025-01-15T10:00:00Z',
            },
          ],
          pagination: { page: 1, limit: 20, total: 40, totalPages: 2 },
        });
      }),
    );
    renderPage();
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();
  });

  it('should navigate to create user page when button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Alice Smith');
    await user.click(screen.getByRole('button', { name: /create user/i }));
    expect(await screen.findByText('Create User Page')).toBeInTheDocument();
  });
});

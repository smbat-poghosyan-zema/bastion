import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { UserCreatePage } from '@/pages/admin/users/user-create';
import { server } from '@/tests/mocks/server';

let capturedBody: Record<string, unknown> | null = null;

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  capturedBody = null;
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      { path: '/admin/users/new', element: <UserCreatePage /> },
      { path: '/admin/users', element: <div>Users List</div> },
      { path: '/admin/users/:id', element: <div>User Detail Page</div> },
    ],
    { initialEntries: ['/admin/users/new'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('UserCreatePage', () => {
  it('should render create user form with all fields', async () => {
    renderPage();
    expect(await screen.findByText('Create User')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByLabelText('Email verified')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create user/i })).toBeInTheDocument();
  });

  it('should show validation errors for empty required fields', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Create User');
    await user.click(screen.getByRole('button', { name: /create user/i }));
    expect(await screen.findByText(/invalid/i)).toBeInTheDocument();
  });

  it('should submit form with correct data and navigate to user detail', async () => {
    server.use(
      http.post('/api/v1/admin/users', async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          data: {
            id: 'user-new-001',
            email: capturedBody['email'],
            emailVerified: false,
            displayName: capturedBody['displayName'],
            avatarUrl: null,
            status: 'active',
            tenantId: 'tenant-456',
            metadata: {},
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Create User');

    await user.type(screen.getByLabelText('Email'), 'newuser@example.com');
    await user.type(screen.getByLabelText('Display name'), 'New User');
    await user.type(screen.getByLabelText('Password'), 'securepassword123');

    await user.click(screen.getByRole('button', { name: /create user/i }));

    await waitFor(() => {
      expect(capturedBody).not.toBeNull();
    });

    expect(capturedBody!['email']).toBe('newuser@example.com');
    expect(capturedBody!['displayName']).toBe('New User');
    expect(capturedBody!['password']).toBe('securepassword123');

    expect(await screen.findByText('User Detail Page')).toBeInTheDocument();
  });

  it('should navigate back to users list when back button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Create User');
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByText('Users List')).toBeInTheDocument();
  });
});

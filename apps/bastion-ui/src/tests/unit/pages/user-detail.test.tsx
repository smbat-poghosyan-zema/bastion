import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { UserDetailPage } from '@/pages/admin/users/user-detail';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage(userId = 'user-001') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      { path: '/admin/users/:id', element: <UserDetailPage /> },
      { path: '/admin/users', element: <div>Users List</div> },
    ],
    { initialEntries: [`/admin/users/${userId}`] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('UserDetailPage', () => {
  it('should render user details with pre-filled form fields', async () => {
    renderPage();
    expect(await screen.findByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('alice@example.com');
    expect(screen.getByLabelText('Display name')).toHaveValue('Alice Smith');
  });

  it('should render details and roles tabs', async () => {
    renderPage();
    await screen.findByText('Alice Smith');
    expect(screen.getByRole('tab', { name: /details/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /roles/i })).toBeInTheDocument();
  });

  it('should show assigned roles when roles tab is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Alice Smith');
    await user.click(screen.getByRole('tab', { name: /roles/i }));
    expect(await screen.findByText('admin')).toBeInTheDocument();
    expect(screen.getByText('Full administrator access')).toBeInTheDocument();
  });

  it('should show the assign role button in roles tab', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Alice Smith');
    await user.click(screen.getByRole('tab', { name: /roles/i }));
    expect(await screen.findByRole('button', { name: /assign role/i })).toBeInTheDocument();
  });

  it('should render delete user button', async () => {
    renderPage();
    await screen.findByText('Alice Smith');
    expect(screen.getByRole('button', { name: /delete user/i })).toBeInTheDocument();
  });

  it('should navigate back when back button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Alice Smith');
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByText('Users List')).toBeInTheDocument();
  });
});

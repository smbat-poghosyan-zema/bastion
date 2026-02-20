import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { RoleDetailPage } from '@/pages/admin/roles/role-detail';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage(roleId = 'role-001') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      { path: '/admin/roles/:id', element: <RoleDetailPage /> },
      { path: '/admin/roles', element: <div>Roles List Page</div> },
    ],
    { initialEntries: [`/admin/roles/${roleId}`] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('RoleDetailPage', () => {
  it('should show loading spinner while fetching role', () => {
    renderPage();
    // The page shows a Loader2 component during loading
    expect(document.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('should render role name and description in header', async () => {
    renderPage();
    expect(await screen.findByText('Role Details')).toBeInTheDocument();
    const names = screen.getAllByText('admin');
    expect(names.length).toBeGreaterThanOrEqual(1);
    const descriptions = screen.getAllByText('Full administrator access');
    expect(descriptions.length).toBeGreaterThanOrEqual(1);
  });

  it('should render back button', async () => {
    renderPage();
    await screen.findByText('Role Details');
    expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
  });

  it('should navigate back to roles list when back button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Role Details');
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByText('Roles List Page')).toBeInTheDocument();
  });

  it('should render role details section', async () => {
    renderPage();
    expect(await screen.findByText('Role Details')).toBeInTheDocument();
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getByText('System role')).toBeInTheDocument();
    expect(screen.getByText('ID')).toBeInTheDocument();
  });

  it('should display role information correctly', async () => {
    renderPage();
    await screen.findByText('Role Details');
    expect(screen.getAllByText('admin').length).toBeGreaterThan(0);
    expect(screen.getByText('Yes')).toBeInTheDocument(); // System role
    expect(screen.getByText('role-001')).toBeInTheDocument();
  });

  it('should render permissions section', async () => {
    renderPage();
    expect(await screen.findByText('Permissions')).toBeInTheDocument();
    expect(screen.getByText(/permissions management coming soon/i)).toBeInTheDocument();
  });

  it('should render add permission button', async () => {
    renderPage();
    await screen.findByText('Permissions');
    expect(screen.getByRole('button', { name: /add permission/i })).toBeInTheDocument();
  });

  it('should open add permission dialog when button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Permissions');
    await user.click(screen.getByRole('button', { name: /add permission/i }));
    expect(await screen.findByText('Create a new permission for this role.')).toBeInTheDocument();
  });

  it('should render delete button', async () => {
    renderPage();
    await screen.findByText('Role Details');
    expect(screen.getByRole('button', { name: /delete role/i })).toBeInTheDocument();
  });

  it('should show confirm dialog when delete button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Role Details');
    await user.click(screen.getByRole('button', { name: /delete role/i }));
    expect(await screen.findByText('Delete role?')).toBeInTheDocument();
    expect(screen.getByText(/this action cannot be undone/i)).toBeInTheDocument();
  });
});

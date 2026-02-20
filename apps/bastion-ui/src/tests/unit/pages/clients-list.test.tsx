import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ClientsListPage } from '@/pages/admin/clients/clients-list';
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
      { path: '/admin/clients', element: <ClientsListPage /> },
      { path: '/admin/clients/new', element: <div>Create Client Page</div> },
      { path: '/admin/clients/:id', element: <div>Client Detail Page</div> },
    ],
    { initialEntries: ['/admin/clients'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('ClientsListPage', () => {
  it('should render page header and create client button', async () => {
    renderPage();
    expect(await screen.findByText('Client Applications')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create client/i })).toBeInTheDocument();
  });

  it('should render client rows from API response', async () => {
    renderPage();
    expect(await screen.findByText('Web App')).toBeInTheDocument();
    expect(screen.getByText('Mobile App')).toBeInTheDocument();
  });

  it('should render type badges', async () => {
    renderPage();
    expect(await screen.findByText('spa')).toBeInTheDocument();
    expect(screen.getByText('mobile')).toBeInTheDocument();
  });

  it('should navigate to create client page when button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Web App');
    await user.click(screen.getByRole('button', { name: /create client/i }));
    expect(await screen.findByText('Create Client Page')).toBeInTheDocument();
  });
});

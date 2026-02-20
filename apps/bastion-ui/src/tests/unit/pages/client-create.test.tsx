import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ClientCreatePage } from '@/pages/admin/clients/client-create';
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
      { path: '/admin/clients/new', element: <ClientCreatePage /> },
      { path: '/admin/clients', element: <div>Clients List Page</div> },
      { path: '/admin/clients/:id', element: <div>Client Detail Page</div> },
    ],
    { initialEntries: ['/admin/clients/new'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('ClientCreatePage', () => {
  it('should render page header', () => {
    renderPage();
    expect(screen.getByText('Create Client')).toBeInTheDocument();
    expect(screen.getByText('Register a new OAuth client application.')).toBeInTheDocument();
  });

  it('should render back button', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
  });

  it('should navigate back to clients list when back button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByText('Clients List Page')).toBeInTheDocument();
  });

  it('should render client form', () => {
    renderPage();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Type')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create client/i })).toBeInTheDocument();
  });
});

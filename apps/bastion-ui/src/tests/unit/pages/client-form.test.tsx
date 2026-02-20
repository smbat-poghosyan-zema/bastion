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
      { path: '/admin/clients', element: <div>Clients List</div> },
      { path: '/admin/clients/:id', element: <div>Client Detail</div> },
    ],
    { initialEntries: ['/admin/clients/new'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('ClientForm - dynamic lists', () => {
  it('should render the create client form', async () => {
    renderPage();
    expect(await screen.findByText('Create Client')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create client/i })).toBeInTheDocument();
  });

  it('should add and remove redirect URIs', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Create Client');

    // Add a redirect URI
    await user.click(screen.getByRole('button', { name: /add uri/i }));
    const uriInputs = screen.getAllByPlaceholderText('https://example.com/callback');
    expect(uriInputs).toHaveLength(1);

    // Add another
    await user.click(screen.getByRole('button', { name: /add uri/i }));
    expect(screen.getAllByPlaceholderText('https://example.com/callback')).toHaveLength(2);

    // Remove the first one (click the first X button in the redirect URIs section)
    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.querySelector('svg.lucide-x') !== null,
    );
    // The first X button corresponds to the first redirect URI
    await user.click(removeButtons[0]!);
    expect(screen.getAllByPlaceholderText('https://example.com/callback')).toHaveLength(1);
  });

  it('should add scope suggestions', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Create Client');

    // Click the openid suggestion button
    await user.click(screen.getByRole('button', { name: 'openid' }));
    expect(screen.getByDisplayValue('openid')).toBeInTheDocument();

    // Click profile suggestion
    await user.click(screen.getByRole('button', { name: 'profile' }));
    expect(screen.getByDisplayValue('profile')).toBeInTheDocument();
  });
});

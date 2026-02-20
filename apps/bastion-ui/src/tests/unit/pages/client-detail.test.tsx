import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ClientDetailPage } from '@/pages/admin/clients/client-detail';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage(clientId = 'client-001') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      { path: '/admin/clients/:id', element: <ClientDetailPage /> },
      { path: '/admin/clients', element: <div>Clients List Page</div> },
    ],
    { initialEntries: [`/admin/clients/${clientId}`] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('ClientDetailPage', () => {
  it('should show loading spinner while fetching client', () => {
    renderPage();
    // The page shows a Loader2 component during loading
    expect(document.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('should render client name and type in header', async () => {
    renderPage();
    expect(await screen.findByText('spa client')).toBeInTheDocument();
    const names = screen.getAllByText('Web App');
    expect(names.length).toBeGreaterThanOrEqual(1);
  });

  it('should render back button', async () => {
    renderPage();
    await screen.findByText('Client Details');
    expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
  });

  it('should navigate back to clients list when back button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Client Details');
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByText('Clients List Page')).toBeInTheDocument();
  });

  it('should render client details section', async () => {
    renderPage();
    expect(await screen.findByText('Client Details')).toBeInTheDocument();
    expect(screen.getByText('Client ID')).toBeInTheDocument();
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Type')).toBeInTheDocument();
    expect(screen.getByText('Created')).toBeInTheDocument();
    expect(screen.getByText('Updated')).toBeInTheDocument();
  });

  it('should render client type badge', async () => {
    renderPage();
    await screen.findByText('Client Details');
    const badges = screen.getAllByText('spa');
    expect(badges.length).toBeGreaterThanOrEqual(1);
  });

  it('should render redirect URIs section', async () => {
    renderPage();
    expect(await screen.findByText('Redirect URIs')).toBeInTheDocument();
    expect(screen.getByText('https://app.example.com/callback')).toBeInTheDocument();
  });

  it('should render allowed scopes section', async () => {
    renderPage();
    expect(await screen.findByText('Allowed Scopes')).toBeInTheDocument();
    expect(screen.getByText('openid')).toBeInTheDocument();
    expect(screen.getByText('profile')).toBeInTheDocument();
    expect(screen.getByText('email')).toBeInTheDocument();
  });

  it('should render settings section', async () => {
    renderPage();
    expect(await screen.findByText('Settings')).toBeInTheDocument();
    expect(screen.getByText('Refresh token enabled')).toBeInTheDocument();
    expect(screen.getByText('Access token TTL')).toBeInTheDocument();
    expect(screen.getByText('Refresh token TTL')).toBeInTheDocument();
    expect(screen.getByText('DPoP required')).toBeInTheDocument();
    expect(screen.getByText('MFA required')).toBeInTheDocument();
  });

  it('should render delete button', async () => {
    renderPage();
    await screen.findByText('Client Details');
    expect(screen.getByRole('button', { name: /delete client/i })).toBeInTheDocument();
  });

  it('should show confirm dialog when delete button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Client Details');
    await user.click(screen.getByRole('button', { name: /delete client/i }));
    expect(await screen.findByText('Delete client?')).toBeInTheDocument();
    expect(screen.getByText(/this action cannot be undone/i)).toBeInTheDocument();
  });
});

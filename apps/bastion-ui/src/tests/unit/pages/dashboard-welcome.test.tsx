import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerAuthCallbacks } from '@/lib/api-client';
import { DashboardPage } from '@/pages/admin/dashboard';
import { useTenantStore } from '@/stores/tenant-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  registerAuthCallbacks({
    getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
    setTokens: vi.fn(),
    onAuthFailure: vi.fn(),
  });
});
afterEach(() => {
  server.resetHandlers();
  useTenantStore.getState().clear();
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DashboardPage — welcome banner', () => {
  it('should render welcome banner when tenant has zero clients', async () => {
    server.use(
      http.get('/api/v1/admin/clients', () => {
        return HttpResponse.json({ data: [] });
      }),
    );

    renderPage();

    const banner = await screen.findByTestId('welcome-banner');
    expect(banner).toBeInTheDocument();
    expect(screen.getByText('Welcome to Bastion!')).toBeInTheDocument();
    expect(
      screen.getByText('Get started by setting up your first client application.'),
    ).toBeInTheDocument();
  });

  it('should render Start Setup link pointing to /admin/getting-started', async () => {
    server.use(
      http.get('/api/v1/admin/clients', () => {
        return HttpResponse.json({ data: [] });
      }),
    );

    renderPage();

    const banner = await screen.findByTestId('welcome-banner');
    const startLink = banner.querySelector('a[href="/admin/getting-started"]');
    expect(startLink).toBeInTheDocument();
    expect(startLink?.textContent).toContain('Start Setup');
  });

  it('should render "Or explore the dashboard" link in the welcome banner', async () => {
    server.use(
      http.get('/api/v1/admin/clients', () => {
        return HttpResponse.json({ data: [] });
      }),
    );

    renderPage();

    await screen.findByTestId('welcome-banner');
    expect(screen.getByText('Or explore the dashboard')).toBeInTheDocument();
  });

  it('should not render welcome banner when tenant has clients', async () => {
    renderPage();

    // Wait for clients data to load (default handler returns 2 clients)
    await screen.findByText('Total Clients');
    // Give time for the query to resolve
    await screen.findAllByText('2');

    expect(screen.queryByTestId('welcome-banner')).not.toBeInTheDocument();
  });

  it('should still render stat cards and quick actions when banner is visible', async () => {
    server.use(
      http.get('/api/v1/admin/clients', () => {
        return HttpResponse.json({ data: [] });
      }),
    );

    renderPage();

    await screen.findByTestId('welcome-banner');
    expect(screen.getByText('Total Users')).toBeInTheDocument();
    expect(screen.getByText('Quick Actions')).toBeInTheDocument();
  });
});

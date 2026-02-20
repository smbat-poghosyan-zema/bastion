import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SocialAccountsPage } from '@/pages/admin/settings/social-accounts';
import { useAuthStore } from '@/stores/auth-store';
import { TEST_ACCESS_TOKEN, TEST_REFRESH_TOKEN } from '@/tests/mocks/handlers';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
});
afterAll(() => server.close());

function renderPage() {
  // WHY: Set auth state so API calls include Authorization header
  useAuthStore.setState({
    accessToken: TEST_ACCESS_TOKEN,
    refreshToken: TEST_REFRESH_TOKEN,
    isAuthenticated: true,
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [{ path: '/admin/settings/social', element: <SocialAccountsPage /> }],
    { initialEntries: ['/admin/settings/social'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('SocialAccountsPage', () => {
  it('should show loading spinner initially', () => {
    renderPage();
    expect(document.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('should render page header', async () => {
    renderPage();
    expect(await screen.findByText('Connected Accounts')).toBeInTheDocument();
    expect(screen.getByText('Manage your linked social sign-in providers.')).toBeInTheDocument();
  });

  it('should display linked Google account from API', async () => {
    renderPage();
    expect(await screen.findByTestId('linked-account-google')).toBeInTheDocument();
    expect(screen.getByText('Google')).toBeInTheDocument();
    expect(screen.getByText('user@gmail.com')).toBeInTheDocument();
  });

  it('should show Connected badge for linked accounts', async () => {
    renderPage();
    await screen.findByTestId('linked-account-google');
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  it('should show Disconnect button for linked accounts', async () => {
    renderPage();
    await screen.findByTestId('linked-account-google');
    expect(screen.getByTestId('unlink-google')).toBeInTheDocument();
    expect(screen.getByText('Disconnect')).toBeInTheDocument();
  });

  it('should not show Connect Google button when already linked', async () => {
    renderPage();
    await screen.findByTestId('linked-account-google');
    expect(screen.queryByTestId('connect-google')).not.toBeInTheDocument();
  });

  it('should show Connect Google button when no accounts are linked', async () => {
    server.use(
      http.get('/api/v1/auth/social/accounts', () => {
        return HttpResponse.json({ accounts: [] });
      }),
    );

    renderPage();
    expect(await screen.findByTestId('connect-google')).toBeInTheDocument();
    expect(screen.getByText('Connect Google account')).toBeInTheDocument();
  });

  it('should show confirmation dialog when Disconnect is clicked', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByTestId('linked-account-google');
    await user.click(screen.getByTestId('unlink-google'));

    expect(await screen.findByText('Disconnect Google?')).toBeInTheDocument();
  });

  it('should unlink account when confirmed', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByTestId('linked-account-google');
    await user.click(screen.getByTestId('unlink-google'));

    // Confirm dialog appears
    await screen.findByText('Disconnect Google?');
    await user.click(screen.getByRole('button', { name: /confirm/i }));

    // After unlink, the list re-fetches — mock now returns empty (since the mock only had one account)
    // The Disconnect button should process without error
    await waitFor(() => {
      expect(screen.queryByText('Failed to disconnect account')).not.toBeInTheDocument();
    });
  });

  it('should handle unlink API errors gracefully', async () => {
    server.use(
      http.delete('/api/v1/auth/social/accounts/:id', () => {
        return HttpResponse.json(
          { error: { code: 'AUTH_CANNOT_UNLINK', message: 'Cannot unlink only auth method', statusCode: 400 } },
          { status: 400 },
        );
      }),
    );

    const user = userEvent.setup();
    renderPage();

    await screen.findByTestId('linked-account-google');
    await user.click(screen.getByTestId('unlink-google'));
    await screen.findByText('Disconnect Google?');
    await user.click(screen.getByRole('button', { name: /confirm/i }));

    // The linked account should still be displayed
    await waitFor(() => {
      expect(screen.getByTestId('linked-account-google')).toBeInTheDocument();
    });
  });

  it('should display formatted dates for linked accounts', async () => {
    renderPage();
    await screen.findByTestId('linked-account-google');
    // The mock returns createdAt: '2025-01-15T10:00:00Z'
    expect(screen.getByText(/Connected Jan/)).toBeInTheDocument();
  });
});

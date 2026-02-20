import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerAuthCallbacks } from '@/lib/api-client';
import { SessionsListPage } from '@/pages/admin/sessions/sessions-list';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  registerAuthCallbacks({
    getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
    setTokens: vi.fn(),
    onAuthFailure: vi.fn(),
  });
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [{ path: '/admin/sessions', element: <SessionsListPage /> }],
    { initialEntries: ['/admin/sessions'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('SessionsListPage', () => {
  it('should render page header and revoke all button', async () => {
    renderPage();
    expect(await screen.findByText('Sessions')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /revoke all sessions/i })).toBeInTheDocument();
  });

  it('should render session rows from API response', async () => {
    renderPage();
    expect(await screen.findByText('a1b2c3d4')).toBeInTheDocument();
    expect(screen.getByText('b2c3d4e5')).toBeInTheDocument();
  });

  it('should render IP addresses', async () => {
    renderPage();
    expect(await screen.findByText('192.168.1.100')).toBeInTheDocument();
    expect(screen.getByText('10.0.0.5')).toBeInTheDocument();
  });

  it('should parse user agents into browser names', async () => {
    renderPage();
    expect(await screen.findByText('Chrome')).toBeInTheDocument();
    expect(screen.getByText('Safari')).toBeInTheDocument();
  });

  it('should show revoke buttons for each session', async () => {
    renderPage();
    await screen.findByText('a1b2c3d4');
    const revokeButtons = screen.getAllByRole('button', { name: /^revoke$/i });
    expect(revokeButtons).toHaveLength(2);
  });

  it('should show confirm dialog when clicking revoke', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('a1b2c3d4');
    const revokeButtons = screen.getAllByRole('button', { name: /^revoke$/i });
    await user.click(revokeButtons[0]!);
    expect(await screen.findByText('Revoke session?')).toBeInTheDocument();
  });

  it('should revoke a session when confirmed', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('a1b2c3d4');
    const revokeButtons = screen.getAllByRole('button', { name: /^revoke$/i });
    await user.click(revokeButtons[0]!);
    const confirmButton = await screen.findByRole('button', { name: /confirm/i });
    await user.click(confirmButton);
    await waitFor(() => {
      expect(screen.queryByText('Revoke session?')).not.toBeInTheDocument();
    });
  });

  it('should show confirm dialog with warning for revoke all', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('a1b2c3d4');
    await user.click(screen.getByRole('button', { name: /revoke all sessions/i }));
    expect(await screen.findByText('Revoke all sessions?')).toBeInTheDocument();
    expect(screen.getByText(/log out ALL users/)).toBeInTheDocument();
  });

  it('should show error state with retry button on fetch failure', async () => {
    server.use(
      http.get('/api/v1/sessions', () => {
        return HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'Server error', statusCode: 500 } },
          { status: 500 },
        );
      }),
    );
    renderPage();
    expect(await screen.findByText('Failed to load sessions.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('should show empty message when no sessions exist', async () => {
    server.use(
      http.get('/api/v1/sessions', () => {
        return HttpResponse.json({ sessions: [] });
      }),
    );
    renderPage();
    expect(await screen.findByText('No active sessions.')).toBeInTheDocument();
  });
});

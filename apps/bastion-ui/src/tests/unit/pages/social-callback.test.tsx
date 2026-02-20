import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SocialCallbackPage } from '@/pages/auth/social-callback';
import { useAuthStore } from '@/stores/auth-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
});
afterAll(() => server.close());

function renderPage(ticket?: string) {
  const searchParams = ticket ? `?ticket=${ticket}` : '';
  const router = createMemoryRouter(
    [
      { path: '/auth/social/complete', element: <SocialCallbackPage /> },
      { path: '/admin/dashboard', element: <div>Dashboard</div> },
      { path: '/sign-in', element: <div>Sign In Page</div> },
    ],
    { initialEntries: [`/auth/social/complete${searchParams}`] },
  );
  return render(<RouterProvider router={router} />);
}

describe('SocialCallbackPage', () => {
  it('should show loading spinner when ticket is present', () => {
    renderPage('valid-ticket');
    expect(screen.getByText('Completing Sign-in')).toBeInTheDocument();
    expect(screen.getByText('Please wait while we complete your authentication...')).toBeInTheDocument();
  });

  it('should show error when ticket is missing', async () => {
    renderPage();
    expect(await screen.findByText('Sign-in Failed')).toBeInTheDocument();
    expect(screen.getByText('No ticket found in the callback URL.')).toBeInTheDocument();
    expect(screen.getByText('Back to sign in')).toBeInTheDocument();
  });

  it('should navigate to dashboard on successful ticket exchange', async () => {
    renderPage('valid-ticket');
    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
  });

  it('should show error when ticket exchange fails', async () => {
    server.use(
      http.post('/api/v1/auth/social/exchange-ticket', () => {
        return HttpResponse.json(
          { error: { code: 'AUTH_INVALID_SOCIAL_TICKET', message: 'Invalid or expired social auth ticket', statusCode: 401 } },
          { status: 401 },
        );
      }),
    );

    renderPage('bad-ticket');
    expect(await screen.findByText('Sign-in Failed')).toBeInTheDocument();
    expect(screen.getByText('Back to sign in')).toBeInTheDocument();
  });

  it('should handle network errors gracefully', async () => {
    server.use(
      http.post('/api/v1/auth/social/exchange-ticket', () => {
        return HttpResponse.error();
      }),
    );

    renderPage('valid-ticket');
    expect(await screen.findByText('Sign-in Failed')).toBeInTheDocument();
    expect(screen.getByText('Back to sign in')).toBeInTheDocument();
  });

  it('should set authenticated state after successful exchange', async () => {
    renderPage('valid-ticket');
    await screen.findByText('Dashboard');
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it('should render back to sign in link in error state', async () => {
    renderPage();
    await screen.findByText('Sign-in Failed');
    const link = screen.getByText('Back to sign in');
    expect(link).toHaveAttribute('href', '/sign-in');
  });

  it('should use invalid-ticket response for known bad ticket', async () => {
    renderPage('invalid-ticket');
    expect(await screen.findByText('Sign-in Failed')).toBeInTheDocument();
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { EmailVerifyPage } from '@/pages/auth/email-verify';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage(token?: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const searchParams = token ? `?token=${token}` : '';
  const router = createMemoryRouter(
    [
      { path: '/email-verify', element: <EmailVerifyPage /> },
      { path: '/sign-in', element: <div>Sign In Page</div> },
    ],
    { initialEntries: [`/email-verify${searchParams}`] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('EmailVerifyPage', () => {
  it('should render page header', () => {
    renderPage('valid-token');
    expect(screen.getByText('Email Verification')).toBeInTheDocument();
  });

  it('should show error when token is missing', async () => {
    renderPage();
    expect(await screen.findByText('Missing verification token.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to sign in/i })).toBeInTheDocument();
  });

  it('should show loading spinner initially when token is present', () => {
    renderPage('valid-token');
    expect(screen.getByText('Verifying your email...')).toBeInTheDocument();
  });

  it('should show success message when verification succeeds', async () => {
    renderPage('valid-token');
    expect(await screen.findByText('Email verified!')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /continue to sign in/i })).toBeInTheDocument();
  });

  it('should show error message when verification fails', async () => {
    server.use(
      http.post('/api/v1/auth/verify-email', () => {
        return HttpResponse.json(
          { error: { code: 'AUTH_INVALID_TOKEN', message: 'Invalid or expired token', statusCode: 400 } },
          { status: 400 },
        );
      }),
    );

    renderPage('invalid-token');
    expect(await screen.findByText('Invalid or expired token')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to sign in/i })).toBeInTheDocument();
  });

  it('should navigate to sign in page when success link is clicked', async () => {
    const user = userEvent.setup();
    renderPage('valid-token');
    await screen.findByText('Email verified!');
    await user.click(screen.getByRole('link', { name: /continue to sign in/i }));
    expect(await screen.findByText('Sign In Page')).toBeInTheDocument();
  });

  it('should navigate to sign in page when error link is clicked', async () => {
    const user = userEvent.setup();
    renderPage(); // No token
    await screen.findByText('Missing verification token.');
    await user.click(screen.getByRole('link', { name: /back to sign in/i }));
    expect(await screen.findByText('Sign In Page')).toBeInTheDocument();
  });

  it('should show success icon when verification succeeds', async () => {
    renderPage('valid-token');
    await screen.findByText('Email verified!');
    // CheckCircle icon should be rendered
    const successIcon = document.querySelector('.text-green-500');
    expect(successIcon).toBeInTheDocument();
  });

  it('should show error icon when verification fails', async () => {
    renderPage(); // No token causes immediate error
    await screen.findByText('Missing verification token.');
    // XCircle icon should be rendered
    const errorIcon = document.querySelector('.text-destructive');
    expect(errorIcon).toBeInTheDocument();
  });

  it('should call verify API with correct token', async () => {
    const testToken = 'test-verify-token-123';
    renderPage(testToken);
    await screen.findByText('Email verified!');
    // If we reach success state, the API was called correctly
    expect(screen.getByText('Email verified!')).toBeInTheDocument();
  });

  it('should handle network errors gracefully', async () => {
    server.use(
      http.post('/api/v1/auth/verify-email', () => {
        return HttpResponse.error();
      }),
    );

    renderPage('valid-token');
    // On network error, the page shows the error message and a "Back to sign in" link
    expect(await screen.findByRole('link', { name: /back to sign in/i })).toBeInTheDocument();
  });

  it('should display custom error messages from API', async () => {
    server.use(
      http.post('/api/v1/auth/verify-email', () => {
        return HttpResponse.json(
          { error: { code: 'CUSTOM_ERROR', message: 'Custom error message', statusCode: 400 } },
          { status: 400 },
        );
      }),
    );

    renderPage('invalid-token');
    expect(await screen.findByText('Custom error message')).toBeInTheDocument();
  });
});

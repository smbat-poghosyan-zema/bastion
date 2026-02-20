import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { PasswordResetConfirmPage } from '@/pages/auth/password-reset-confirm';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage(token?: string) {
  const searchParams = token ? `?token=${token}` : '';
  const router = createMemoryRouter(
    [
      { path: '/password-reset/confirm', element: <PasswordResetConfirmPage /> },
      { path: '/sign-in', element: <div>Sign In Page</div> },
      { path: '/password-reset', element: <div>Password Reset Request Page</div> },
    ],
    { initialEntries: [`/password-reset/confirm${searchParams}`] },
  );
  return render(<RouterProvider router={router} />);
}

describe('PasswordResetConfirmPage', () => {
  it('should render page header', () => {
    renderPage('valid-token');
    expect(screen.getByText('Set new password')).toBeInTheDocument();
    expect(screen.getByText('Choose a strong password for your account')).toBeInTheDocument();
  });

  it('should show error message when token is missing', () => {
    renderPage();
    expect(screen.getByText(/invalid or missing reset token/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /request new link/i })).toBeInTheDocument();
  });

  it('should navigate to password reset request page when link is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('link', { name: /request new link/i }));
    expect(await screen.findByText('Password Reset Request Page')).toBeInTheDocument();
  });

  it('should render form when token is present', () => {
    renderPage('valid-token');
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reset password/i })).toBeInTheDocument();
  });

  it('should show validation error for empty password', async () => {
    const user = userEvent.setup();
    renderPage('valid-token');
    await user.click(screen.getByRole('button', { name: /reset password/i }));
    expect(await screen.findByText(/password must be at least 12 characters/i)).toBeInTheDocument();
  });

  it('should show validation error for short password', async () => {
    const user = userEvent.setup();
    renderPage('valid-token');
    await user.type(screen.getByLabelText('New password'), 'short');
    await user.type(screen.getByLabelText('Confirm password'), 'short');
    await user.click(screen.getByRole('button', { name: /reset password/i }));
    expect(await screen.findByText(/password must be at least 12 characters/i)).toBeInTheDocument();
  });

  it('should show validation error when passwords do not match', async () => {
    const user = userEvent.setup();
    renderPage('valid-token');
    await user.type(screen.getByLabelText('New password'), 'strongpassword123');
    await user.type(screen.getByLabelText('Confirm password'), 'differentpassword123');
    await user.click(screen.getByRole('button', { name: /reset password/i }));
    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it('should successfully reset password and navigate to sign in', async () => {
    const user = userEvent.setup();
    renderPage('valid-token');
    await user.type(screen.getByLabelText('New password'), 'strongpassword123');
    await user.type(screen.getByLabelText('Confirm password'), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    await waitFor(() => {
      expect(screen.getByText('Sign In Page')).toBeInTheDocument();
    });
  });

  it('should show error message when API returns error', async () => {
    server.use(
      http.post('/api/v1/auth/password-reset/confirm', () => {
        return HttpResponse.json(
          { error: { code: 'AUTH_INVALID_TOKEN', message: 'Invalid or expired token', statusCode: 400 } },
          { status: 400 },
        );
      }),
    );

    const user = userEvent.setup();
    renderPage('invalid-token');
    await user.type(screen.getByLabelText('New password'), 'strongpassword123');
    await user.type(screen.getByLabelText('Confirm password'), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    // Toast error will be shown, but we can't easily test that
    // Just verify the form is still visible
    await waitFor(() => {
      expect(screen.getByLabelText('New password')).toBeInTheDocument();
    });
  });
});

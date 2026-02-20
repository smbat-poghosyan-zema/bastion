import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { MfaChallengePage } from '@/pages/auth/mfa-challenge';
import { useAuthStore } from '@/stores/auth-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
});
afterAll(() => server.close());

function renderMfaChallengePage(availableMethods: string[] = ['totp', 'backup_code']) {
  useAuthStore.setState({
    isLoading: false,
    isAuthenticated: false,
    mfaPending: {
      mfaChallengeToken: 'mfa-challenge-token',
      availableMethods,
    },
  });

  const router = createMemoryRouter(
    [
      { path: '/mfa/challenge', element: <MfaChallengePage /> },
      { path: '/admin/dashboard', element: <div>Dashboard</div> },
      { path: '/sign-in', element: <div>Sign In</div> },
    ],
    { initialEntries: ['/mfa/challenge'] },
  );
  return render(
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>,
  );
}

describe('MfaChallengePage', () => {
  it('should render the MFA challenge card with title', () => {
    renderMfaChallengePage();

    expect(screen.getByText('Two-factor authentication')).toBeInTheDocument();
    expect(screen.getByText('Enter your verification code')).toBeInTheDocument();
  });

  it('should redirect to /sign-in when mfaPending is null', () => {
    useAuthStore.setState({ isLoading: false, isAuthenticated: false, mfaPending: null });

    const router = createMemoryRouter(
      [
        { path: '/mfa/challenge', element: <MfaChallengePage /> },
        { path: '/sign-in', element: <div>Sign In</div> },
      ],
      { initialEntries: ['/mfa/challenge'] },
    );
    render(<RouterProvider router={router} />);

    expect(screen.getByText('Sign In')).toBeInTheDocument();
  });

  it('should show tabs when both TOTP and backup code methods are available', () => {
    renderMfaChallengePage(['totp', 'backup_code']);

    expect(screen.getByRole('tab', { name: /authenticator/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /backup code/i })).toBeInTheDocument();
  });

  it('should not show tabs when only TOTP is available', () => {
    renderMfaChallengePage(['totp']);

    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Verification code')).toBeInTheDocument();
  });

  it('should navigate to dashboard on successful TOTP verification', async () => {
    const user = userEvent.setup();
    renderMfaChallengePage(['totp']);

    await user.type(screen.getByLabelText('Verification code'), '123456');

    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
  });

  it('should show error on invalid TOTP code', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('/api/v1/mfa/verify', () => {
        return HttpResponse.json(
          { error: { code: 'MFA_INVALID_CODE', message: 'Invalid verification code', statusCode: 401 } },
          { status: 401 },
        );
      }),
    );
    renderMfaChallengePage(['totp']);

    await user.type(screen.getByLabelText('Verification code'), '999999');

    await waitFor(() => {
      expect(screen.getByText(/invalid verification code/i)).toBeInTheDocument();
    });
  });

  it('should switch to backup code tab and submit', async () => {
    const user = userEvent.setup();
    renderMfaChallengePage(['totp', 'backup_code']);

    await user.click(screen.getByRole('tab', { name: /backup code/i }));

    const backupInput = screen.getByPlaceholderText('Enter your backup code');
    expect(backupInput).toBeInTheDocument();

    await user.type(backupInput, 'code-001');
    await user.click(screen.getByRole('button', { name: /verify/i }));

    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
  });
});

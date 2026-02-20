import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { MfaEnrollPage } from '@/pages/auth/mfa-enroll';
import { useAuthStore } from '@/stores/auth-store';
import { TEST_ACCESS_TOKEN, TEST_REFRESH_TOKEN } from '@/tests/mocks/handlers';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
});
afterAll(() => server.close());

function renderMfaEnrollPage() {
  useAuthStore.setState({
    isLoading: false,
    isAuthenticated: true,
    accessToken: TEST_ACCESS_TOKEN,
    refreshToken: TEST_REFRESH_TOKEN,
    user: {
      sub: 'user-123',
      email: 'test@example.com',
      displayName: 'Test User',
      tenantId: 'tenant-456',
    },
  });

  const router = createMemoryRouter(
    [
      { path: '/mfa/enroll', element: <MfaEnrollPage /> },
      { path: '/admin/settings/mfa', element: <div>MFA Settings</div> },
    ],
    { initialEntries: ['/mfa/enroll'] },
  );
  return render(
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>,
  );
}

describe('MfaEnrollPage', () => {
  it('should show step 1 with QR code on mount', async () => {
    renderMfaEnrollPage();

    expect(screen.getByText('Set up authenticator')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();

    // Wait for QR code to appear
    await waitFor(() => {
      expect(screen.getByText(/scan this qr code/i)).toBeInTheDocument();
    });

    // Should show the manual secret
    expect(screen.getByText(/can't scan/i)).toBeInTheDocument();
    expect(screen.getByText(/JBSW Y3DP EHPK 3PXP/)).toBeInTheDocument();
  });

  it('should show Next button in step 1', async () => {
    renderMfaEnrollPage();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument();
    });
  });

  it('should advance to step 2 when Next is clicked', async () => {
    const user = userEvent.setup();
    renderMfaEnrollPage();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /next/i }));

    expect(screen.getByText('Verify setup')).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
    expect(screen.getByLabelText('Verification code')).toBeInTheDocument();
  });

  it('should advance to step 3 after successful verification', async () => {
    const user = userEvent.setup();
    renderMfaEnrollPage();

    // Go to step 2
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /next/i }));

    // Enter TOTP code
    await user.type(screen.getByLabelText('Verification code'), '123456');

    // Wait for step 3
    await waitFor(() => {
      expect(screen.getByText('Backup codes')).toBeInTheDocument();
    });
    expect(screen.getByText('Step 3 of 3')).toBeInTheDocument();
    expect(screen.getByText(/save these codes/i)).toBeInTheDocument();
    expect(screen.getByText('code-001')).toBeInTheDocument();
  });

  it('should show error in step 2 when verification fails', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('/api/v1/mfa/totp/verify', () => {
        return HttpResponse.json(
          { error: { code: 'MFA_INVALID_CODE', message: 'Invalid code', statusCode: 400 } },
          { status: 400 },
        );
      }),
    );
    renderMfaEnrollPage();

    // Go to step 2
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /next/i }));

    await user.type(screen.getByLabelText('Verification code'), '123456');

    await waitFor(() => {
      expect(screen.getByText(/invalid code/i)).toBeInTheDocument();
    });
  });

  it('should show enrollment error when API fails', async () => {
    server.use(
      http.post('/api/v1/mfa/totp/enroll', () => {
        return HttpResponse.json(
          { error: { code: 'MFA_ERROR', message: 'Enrollment failed', statusCode: 500 } },
          { status: 500 },
        );
      }),
    );
    renderMfaEnrollPage();

    await waitFor(() => {
      expect(screen.getByText(/enrollment failed/i)).toBeInTheDocument();
    });
  });

  it('should navigate to MFA settings when Done is clicked', async () => {
    const user = userEvent.setup();
    renderMfaEnrollPage();

    // Step 1 -> 2
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /next/i }));

    // Step 2 -> 3
    await user.type(screen.getByLabelText('Verification code'), '123456');

    await waitFor(() => {
      expect(screen.getByText('Backup codes')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /done/i }));

    expect(await screen.findByText('MFA Settings')).toBeInTheDocument();
  });
});

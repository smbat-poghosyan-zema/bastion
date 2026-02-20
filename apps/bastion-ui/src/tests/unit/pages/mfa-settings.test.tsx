import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { MfaSettingsPage } from '@/pages/admin/settings/mfa-settings';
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
      { path: '/admin/settings/mfa', element: <MfaSettingsPage /> },
      { path: '/mfa/enroll', element: <div>MFA Enroll Page</div> },
    ],
    { initialEntries: ['/admin/settings/mfa'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('MfaSettingsPage', () => {
  it('should show loading spinner while fetching status', () => {
    renderPage();
    // The page shows a Loader2 component, not a role="status" element
    expect(document.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('should render page header', async () => {
    renderPage();
    expect(await screen.findByText('MFA Settings')).toBeInTheDocument();
    expect(screen.getByText('Manage your multi-factor authentication.')).toBeInTheDocument();
  });

  it('should render TOTP section when disabled', async () => {
    renderPage();
    expect(await screen.findByText('Authenticator app (TOTP)')).toBeInTheDocument();
    expect(screen.getByText('Add an extra layer of security to your account.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /enable totp/i })).toBeInTheDocument();
  });

  it('should not render backup codes section when TOTP is disabled', async () => {
    renderPage();
    await screen.findByText('Authenticator app (TOTP)');
    expect(screen.queryByText('Backup codes')).not.toBeInTheDocument();
  });

  it('should navigate to enroll page when enable button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Authenticator app (TOTP)');
    await user.click(screen.getByRole('button', { name: /enable totp/i }));
    expect(await screen.findByText('MFA Enroll Page')).toBeInTheDocument();
  });

  it('should render TOTP section when enabled', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: true,
          backupCodesRemaining: 5,
        });
      }),
    );

    renderPage();
    expect(await screen.findByText('Authenticator app (TOTP)')).toBeInTheDocument();
    expect(screen.getByText('Your account is protected with an authenticator app.')).toBeInTheDocument();
    expect(screen.getByText('Enabled')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /disable totp/i })).toBeInTheDocument();
  });

  it('should show confirm dialog when disable button is clicked', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: false,
          backupCodesRemaining: 0,
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Enabled');
    await user.click(screen.getByRole('button', { name: /disable totp/i }));
    expect(await screen.findByText('Disable two-factor authentication?')).toBeInTheDocument();
    expect(screen.getByText(/are you sure\? this will make your account less secure/i)).toBeInTheDocument();
  });

  it('should render backup codes section when TOTP is enabled', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: true,
          backupCodesRemaining: 3,
        });
      }),
    );

    renderPage();
    expect(await screen.findByText('Backup codes')).toBeInTheDocument();
    expect(screen.getByText('3 backup codes remaining.')).toBeInTheDocument();
  });

  it('should show regenerate button for backup codes', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: true,
          backupCodesRemaining: 8,
        });
      }),
    );

    renderPage();
    await screen.findByText('Backup codes');
    expect(screen.getByRole('button', { name: /regenerate backup codes/i })).toBeInTheDocument();
  });

  it('should show generate button when no backup codes exist', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: false,
          backupCodesRemaining: 0,
        });
      }),
    );

    renderPage();
    await screen.findByText('Backup codes');
    expect(screen.getByText('No backup codes generated yet.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /generate backup codes/i })).toBeInTheDocument();
  });

  it('should show confirm dialog when regenerate codes button is clicked', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: true,
          backupCodesRemaining: 5,
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Backup codes');
    await user.click(screen.getByRole('button', { name: /regenerate backup codes/i }));
    expect(await screen.findByText('Regenerate backup codes?')).toBeInTheDocument();
    expect(screen.getByText(/this will invalidate all existing backup codes/i)).toBeInTheDocument();
  });

  it('should display backup codes after generation', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: true,
          backupCodesRemaining: 5,
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Backup codes');
    await user.click(screen.getByRole('button', { name: /regenerate backup codes/i }));

    // Confirm the dialog
    const confirmButtons = screen.getAllByRole('button');
    const confirmButton = confirmButtons.find(btn => btn.textContent === 'Confirm');
    if (confirmButton) {
      await user.click(confirmButton);
    }

    // Check for the generated codes
    await waitFor(() => {
      expect(screen.getByText(/save these codes in a safe place/i)).toBeInTheDocument();
    });
    expect(screen.getByText('code-001')).toBeInTheDocument();
    expect(screen.getByText('code-002')).toBeInTheDocument();
    expect(screen.getByText('code-003')).toBeInTheDocument();
  });

  it('should show copy all codes button after generation', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: true,
          backupCodesRemaining: 5,
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Backup codes');
    await user.click(screen.getByRole('button', { name: /regenerate backup codes/i }));

    const confirmButtons = screen.getAllByRole('button');
    const confirmButton = confirmButtons.find(btn => btn.textContent === 'Confirm');
    if (confirmButton) {
      await user.click(confirmButton);
    }

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /copy all codes/i })).toBeInTheDocument();
    });
  });

  it('should display all 8 backup codes', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: true,
          backupCodesRemaining: 5,
        });
      }),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Backup codes');
    await user.click(screen.getByRole('button', { name: /regenerate backup codes/i }));

    const confirmButtons = screen.getAllByRole('button');
    const confirmButton = confirmButtons.find(btn => btn.textContent === 'Confirm');
    if (confirmButton) {
      await user.click(confirmButton);
    }

    await waitFor(() => {
      expect(screen.getByText('code-008')).toBeInTheDocument();
    });
    expect(screen.getByText('code-001')).toBeInTheDocument();
    expect(screen.getByText('code-004')).toBeInTheDocument();
    expect(screen.getByText('code-008')).toBeInTheDocument();
  });

  it('should show singular text when 1 backup code remaining', async () => {
    server.use(
      http.get('/api/v1/mfa/status', () => {
        return HttpResponse.json({
          totpEnabled: true,
          backupCodesEnabled: true,
          backupCodesRemaining: 1,
        });
      }),
    );

    renderPage();
    expect(await screen.findByText('1 backup code remaining.')).toBeInTheDocument();
  });
});

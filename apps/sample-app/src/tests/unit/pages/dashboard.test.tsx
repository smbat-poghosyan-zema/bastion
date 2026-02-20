import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DashboardPage } from '@/pages/dashboard';

/** Build a fake JWT with the given payload. */
function fakeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'ES256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.fake-sig`;
}

const NOW_SEC = Math.floor(Date.now() / 1000);
const TEST_TOKEN = fakeJwt({
  sub: 'user-123',
  email: 'test@example.com',
  tenant_id: 'tenant-456',
  iat: NOW_SEC - 60,
  exp: NOW_SEC + 300,
});

let authState: { accessToken: string | null } = { accessToken: TEST_TOKEN };
const configState = { tenantId: 'tenant-456', clientId: 'client-789', apiBaseUrl: '/api' };

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (s: typeof authState) => unknown) => selector(authState),
}));

vi.mock('@/stores/config-store', () => ({
  useConfigStore: (selector: (s: typeof configState) => unknown) => selector(configState),
}));

describe('DashboardPage', () => {
  it('should render the dashboard heading', () => {
    render(<DashboardPage />);
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('should display JWT claims table', () => {
    render(<DashboardPage />);
    expect(screen.getByText('JWT Claims')).toBeInTheDocument();
    expect(screen.getByText('sub')).toBeInTheDocument();
    expect(screen.getByText('user-123')).toBeInTheDocument();
    expect(screen.getByText('email')).toBeInTheDocument();
    expect(screen.getByText('test@example.com')).toBeInTheDocument();
    expect(screen.getByText('tenant_id')).toBeInTheDocument();
    // tenant-456 appears in both claims table and connection info, so use getAllByText
    expect(screen.getAllByText('tenant-456').length).toBeGreaterThanOrEqual(1);
  });

  it('should display token expiry countdown', () => {
    render(<DashboardPage />);
    expect(screen.getByText('Token Expiry')).toBeInTheDocument();
    // The countdown is displayed in a <p> with text-2xl class containing MM:SS
    const allP = document.querySelectorAll('p.text-2xl');
    expect(allP.length).toBe(1);
    expect(allP[0]?.textContent).toMatch(/\d{2}:\d{2}/);
  });

  it('should toggle raw token visibility', async () => {
    const user = userEvent.setup();
    render(<DashboardPage />);

    expect(screen.getByText('Show Raw Token')).toBeInTheDocument();
    expect(screen.queryByText(TEST_TOKEN)).not.toBeInTheDocument();

    await user.click(screen.getByText('Show Raw Token'));
    expect(screen.getByText(TEST_TOKEN)).toBeInTheDocument();
    expect(screen.getByText('Hide Raw Token')).toBeInTheDocument();

    await user.click(screen.getByText('Hide Raw Token'));
    expect(screen.queryByText(TEST_TOKEN)).not.toBeInTheDocument();
  });

  it('should display connection info', () => {
    render(<DashboardPage />);
    const section = screen.getByTestId('connection-info');
    expect(section).toBeInTheDocument();
    expect(screen.getByText('Connection Info')).toBeInTheDocument();
    expect(screen.getByText('Tenant ID')).toBeInTheDocument();
    expect(screen.getByText('Client ID')).toBeInTheDocument();
    expect(screen.getByText('client-789')).toBeInTheDocument();
    expect(screen.getByText('/api')).toBeInTheDocument();
  });

  it('should show message when no access token is available', () => {
    const prev = authState;
    authState = { accessToken: null };
    render(<DashboardPage />);
    expect(screen.getByText('No access token available.')).toBeInTheDocument();
    authState = prev;
  });

  it('should show no expiry message when token lacks exp claim', () => {
    const tokenNoExp = fakeJwt({ sub: 'user-1' });
    const prev = authState;
    authState = { accessToken: tokenNoExp };
    render(<DashboardPage />);
    expect(screen.getByText('No expiry claim found.')).toBeInTheDocument();
    authState = prev;
  });

  it('should show dash for missing highlight claims', () => {
    const tokenMinimal = fakeJwt({ sub: 'user-1' });
    const prev = authState;
    authState = { accessToken: tokenMinimal };
    render(<DashboardPage />);
    // email, tenant_id, iat, exp should show dashes
    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(3);
    authState = prev;
  });
});

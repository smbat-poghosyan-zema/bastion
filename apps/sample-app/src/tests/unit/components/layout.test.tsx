import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Layout } from '@/components/layout';

const mockSignOut = vi.fn().mockResolvedValue(undefined);

let authState = {
  user: { sub: 'u1', email: 'user@test.com', displayName: 'Test', tenantId: 't1' },
  signOut: mockSignOut,
};

let configState = { tenantId: 'tenant-abc' };

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (s: typeof authState) => unknown) => selector(authState),
}));

vi.mock('@/stores/config-store', () => ({
  useConfigStore: (selector: (s: typeof configState) => unknown) => selector(configState),
}));

function renderLayout() {
  return render(
    <MemoryRouter>
      <Layout />
    </MemoryRouter>,
  );
}

describe('Layout', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should render the app name', () => {
    renderLayout();
    expect(screen.getByText('Bastion Demo')).toBeInTheDocument();
  });

  it('should render navigation links', () => {
    renderLayout();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Profile')).toBeInTheDocument();
    expect(screen.getByText('Reconfigure')).toBeInTheDocument();
  });

  it('should show the tenant chip when tenantId is set', () => {
    renderLayout();
    expect(screen.getByTestId('tenant-chip')).toHaveTextContent('tenant-abc');
  });

  it('should not show tenant chip when tenantId is empty', () => {
    configState = { tenantId: '' };
    renderLayout();
    expect(screen.queryByTestId('tenant-chip')).not.toBeInTheDocument();
    configState = { tenantId: 'tenant-abc' };
  });

  it('should display the user email', () => {
    renderLayout();
    expect(screen.getByText('user@test.com')).toBeInTheDocument();
  });

  it('should not show email when user has no email', () => {
    const prev = authState;
    authState = { ...authState, user: { sub: 'u1', email: '', displayName: 'Test', tenantId: 't1' } };
    renderLayout();
    expect(screen.queryByText('user@test.com')).not.toBeInTheDocument();
    authState = prev;
  });

  it('should call signOut when Sign Out button is clicked', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(screen.getByText('Sign Out'));
    expect(mockSignOut).toHaveBeenCalled();
  });
});

import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PlatformAdminBadge } from '@/components/shared/platform-admin-badge';
import { useTenantStore } from '@/stores/tenant-store';

afterEach(() => {
  useTenantStore.getState().clear();
  vi.restoreAllMocks();
});

describe('PlatformAdminBadge', () => {
  it('should render the badge when isPlatformAdmin is true', () => {
    useTenantStore.setState({ isPlatformAdmin: true });

    render(<PlatformAdminBadge />);

    expect(screen.getByTestId('platform-admin-badge')).toBeInTheDocument();
    expect(screen.getByText('Platform Admin')).toBeInTheDocument();
  });

  it('should render nothing when isPlatformAdmin is false', () => {
    useTenantStore.setState({ isPlatformAdmin: false });

    const { container } = render(<PlatformAdminBadge />);

    expect(container.innerHTML).toBe('');
    expect(screen.queryByTestId('platform-admin-badge')).not.toBeInTheDocument();
  });
});

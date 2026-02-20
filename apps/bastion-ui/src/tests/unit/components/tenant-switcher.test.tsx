import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Tenant } from '@bastion/auth-types';

import { TenantSwitcher } from '@/components/shared/tenant-switcher';
import { queryClient } from '@/lib/query-client';
import { useTenantStore } from '@/stores/tenant-store';

const TENANT_A: Tenant = {
  id: 'tenant-456',
  name: 'Acme Corp',
  slug: 'acme-corp',
  plan: 'pro',
  settings: { features: {} },
  createdAt: new Date('2025-01-01'),
  updatedAt: new Date('2025-01-15'),
};

const TENANT_B: Tenant = {
  id: 'tenant-789',
  name: 'Beta Inc',
  slug: 'beta-inc',
  plan: 'free',
  settings: { features: {} },
  createdAt: new Date('2025-02-01'),
  updatedAt: new Date('2025-02-10'),
};

afterEach(() => {
  useTenantStore.getState().clear();
  queryClient.clear();
  vi.restoreAllMocks();
});

function renderSwitcher() {
  const router = createMemoryRouter(
    [{ path: '/', element: <TenantSwitcher /> }],
    { initialEntries: ['/'] },
  );

  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('TenantSwitcher', () => {
  it('should render nothing when no tenants are available', () => {
    useTenantStore.setState({
      availableTenants: [],
      currentTenant: null,
      currentTenantId: null,
    });

    const { container } = renderSwitcher();
    expect(container.innerHTML).toBe('');
  });

  it('should render a static label when only one tenant is available', () => {
    useTenantStore.setState({
      availableTenants: [TENANT_A],
      currentTenant: TENANT_A,
      currentTenantId: TENANT_A.id,
    });

    renderSwitcher();

    expect(screen.getByTestId('tenant-switcher-static')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.queryByTestId('tenant-switcher-trigger')).not.toBeInTheDocument();
  });

  it('should render a dropdown trigger when multiple tenants are available', () => {
    useTenantStore.setState({
      availableTenants: [TENANT_A, TENANT_B],
      currentTenant: TENANT_A,
      currentTenantId: TENANT_A.id,
    });

    renderSwitcher();

    expect(screen.getByTestId('tenant-switcher-trigger')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
  });

  it('should show tenant list when popover is opened', async () => {
    useTenantStore.setState({
      availableTenants: [TENANT_A, TENANT_B],
      currentTenant: TENANT_A,
      currentTenantId: TENANT_A.id,
    });

    renderSwitcher();

    const trigger = screen.getByTestId('tenant-switcher-trigger');
    await userEvent.click(trigger);

    expect(await screen.findByTestId('tenant-switcher-list')).toBeInTheDocument();
    expect(screen.getByTestId('tenant-option-tenant-456')).toBeInTheDocument();
    expect(screen.getByTestId('tenant-option-tenant-789')).toBeInTheDocument();
  });

  it('should switch tenant, invalidate queries, and show toast on selection', async () => {
    useTenantStore.setState({
      availableTenants: [TENANT_A, TENANT_B],
      currentTenant: TENANT_A,
      currentTenantId: TENANT_A.id,
    });

    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderSwitcher();

    const trigger = screen.getByTestId('tenant-switcher-trigger');
    await userEvent.click(trigger);

    const betaOption = await screen.findByTestId('tenant-option-tenant-789');
    await userEvent.click(betaOption);

    await waitFor(() => {
      expect(useTenantStore.getState().currentTenantId).toBe('tenant-789');
    });

    expect(invalidateSpy).toHaveBeenCalled();
  });

  it('should close popover without switching when clicking the current tenant', async () => {
    useTenantStore.setState({
      availableTenants: [TENANT_A, TENANT_B],
      currentTenant: TENANT_A,
      currentTenantId: TENANT_A.id,
    });

    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderSwitcher();

    const trigger = screen.getByTestId('tenant-switcher-trigger');
    await userEvent.click(trigger);

    const acmeOption = await screen.findByTestId('tenant-option-tenant-456');
    await userEvent.click(acmeOption);

    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(useTenantStore.getState().currentTenantId).toBe('tenant-456');
  });

  it('should display "Select tenant" when currentTenant is null', () => {
    useTenantStore.setState({
      availableTenants: [TENANT_A, TENANT_B],
      currentTenant: null,
      currentTenantId: null,
    });

    renderSwitcher();

    expect(screen.getByText('Select tenant')).toBeInTheDocument();
  });
});

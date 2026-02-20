import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { UserDetailPage } from '@/pages/admin/users/user-detail';
import { useAuthStore } from '@/stores/auth-store';
import { useTenantStore } from '@/stores/tenant-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
  useTenantStore.getState().clear();
});
afterAll(() => server.close());

const MOCK_USER_BASE = {
  email: 'alice@example.com',
  emailVerified: true,
  displayName: 'Alice Smith',
  avatarUrl: null,
  status: 'active',
  tenantId: 'tenant-456',
  metadata: {},
  createdAt: '2025-01-15T10:00:00Z',
  updatedAt: '2025-01-15T10:00:00Z',
};

function overrideUserHandler(userId: string, isPlatformAdmin: boolean) {
  server.use(
    http.get(`/api/v1/admin/users/${userId}`, () => {
      return HttpResponse.json({
        data: { id: userId, ...MOCK_USER_BASE, isPlatformAdmin },
      });
    }),
  );
}

function renderPage(userId = 'user-001') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      { path: '/admin/users/:id', element: <UserDetailPage /> },
      { path: '/admin/users', element: <div>Users List</div> },
    ],
    { initialEntries: [`/admin/users/${userId}`] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster />
    </QueryClientProvider>,
  );
}

describe('UserDetailPage — Platform Admin Section', () => {
  describe('visibility', () => {
    it('should show Platform Admin Status section when canManageTenants is true', async () => {
      useTenantStore.setState({ isPlatformAdmin: true });
      overrideUserHandler('user-001', false);

      renderPage();

      expect(await screen.findByText('Platform Admin Status')).toBeInTheDocument();
    });

    it('should hide Platform Admin Status section when canManageTenants is false', async () => {
      useTenantStore.setState({ isPlatformAdmin: false });
      overrideUserHandler('user-001', false);

      renderPage();

      await screen.findByText('Alice Smith');
      expect(screen.queryByText('Platform Admin Status')).not.toBeInTheDocument();
    });
  });

  describe('promote button', () => {
    it('should show Promote to Platform Admin button when user is not platform admin', async () => {
      useTenantStore.setState({ isPlatformAdmin: true });
      useAuthStore.setState({
        user: { sub: 'user-123', email: 'test@example.com', displayName: 'Test', tenantId: 'tenant-456' },
      });
      overrideUserHandler('user-001', false);

      renderPage('user-001');

      expect(await screen.findByRole('button', { name: /promote to platform admin/i })).toBeInTheDocument();
    });

    it('should call promote API endpoint when confirmed', async () => {
      const user = userEvent.setup();
      useTenantStore.setState({ isPlatformAdmin: true });
      useAuthStore.setState({
        user: { sub: 'user-123', email: 'test@example.com', displayName: 'Test', tenantId: 'tenant-456' },
      });
      overrideUserHandler('user-001', false);

      renderPage('user-001');

      const promoteBtn = await screen.findByRole('button', { name: /promote to platform admin/i });
      await user.click(promoteBtn);

      // Confirm dialog should appear
      expect(await screen.findByRole('heading', { name: /promote to platform admin/i })).toBeInTheDocument();
      expect(
        screen.getByText(/grant platform-wide admin access/),
      ).toBeInTheDocument();

      const confirmBtn = screen.getByRole('button', { name: /confirm/i });
      await user.click(confirmBtn);

      await waitFor(() => {
        expect(screen.getByText('User promoted to platform admin')).toBeInTheDocument();
      });
    });
  });

  describe('demote button', () => {
    it('should show Demote from Platform Admin button when user is platform admin', async () => {
      useTenantStore.setState({ isPlatformAdmin: true });
      useAuthStore.setState({
        user: { sub: 'user-123', email: 'test@example.com', displayName: 'Test', tenantId: 'tenant-456' },
      });
      overrideUserHandler('user-001', true);

      renderPage('user-001');

      expect(await screen.findByRole('button', { name: /demote from platform admin/i })).toBeInTheDocument();
    });

    it('should show Platform Admin badge when user is platform admin', async () => {
      useTenantStore.setState({ isPlatformAdmin: true });
      overrideUserHandler('user-001', true);

      renderPage('user-001');

      expect(await screen.findByText('Platform Admin')).toBeInTheDocument();
      expect(screen.getByText(/platform-wide administrative access/)).toBeInTheDocument();
    });

    it('should call demote API endpoint when confirmed', async () => {
      const user = userEvent.setup();
      useTenantStore.setState({ isPlatformAdmin: true });
      useAuthStore.setState({
        user: { sub: 'user-123', email: 'test@example.com', displayName: 'Test', tenantId: 'tenant-456' },
      });
      overrideUserHandler('user-001', true);

      renderPage('user-001');

      const demoteBtn = await screen.findByRole('button', { name: /demote from platform admin/i });
      await user.click(demoteBtn);

      // Confirm dialog should appear with session revocation warning
      expect(await screen.findByRole('heading', { name: /demote platform admin/i })).toBeInTheDocument();
      expect(
        screen.getByText(/revoke platform-wide admin access and terminate all active sessions/),
      ).toBeInTheDocument();

      const confirmBtn = screen.getByRole('button', { name: /confirm/i });
      await user.click(confirmBtn);

      await waitFor(() => {
        expect(screen.getByText('User demoted from platform admin')).toBeInTheDocument();
      });
    });
  });

  describe('self-protection', () => {
    it('should disable promote/demote for the current user', async () => {
      useTenantStore.setState({ isPlatformAdmin: true });
      useAuthStore.setState({
        user: { sub: 'user-001', email: 'test@example.com', displayName: 'Test', tenantId: 'tenant-456' },
      });
      overrideUserHandler('user-001', true);

      renderPage('user-001');

      await screen.findByText('Platform Admin Status');
      expect(screen.getByText('You cannot change your own platform admin status.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /demote from platform admin/i })).not.toBeInTheDocument();
    });

    it('should show self-protection message for non-platform-admin self', async () => {
      useTenantStore.setState({ isPlatformAdmin: true });
      useAuthStore.setState({
        user: { sub: 'user-001', email: 'test@example.com', displayName: 'Test', tenantId: 'tenant-456' },
      });
      overrideUserHandler('user-001', false);

      renderPage('user-001');

      await screen.findByText('Platform Admin Status');
      expect(screen.getByText('You cannot change your own platform admin status.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /promote to platform admin/i })).not.toBeInTheDocument();
    });
  });

  describe('confirmation dialogs', () => {
    it('should show confirmation dialog before promoting', async () => {
      const user = userEvent.setup();
      useTenantStore.setState({ isPlatformAdmin: true });
      useAuthStore.setState({
        user: { sub: 'user-123', email: 'test@example.com', displayName: 'Test', tenantId: 'tenant-456' },
      });
      overrideUserHandler('user-001', false);

      renderPage('user-001');

      const promoteBtn = await screen.findByRole('button', { name: /promote to platform admin/i });
      await user.click(promoteBtn);

      expect(await screen.findByRole('heading', { name: /promote to platform admin/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /confirm/i })).toBeInTheDocument();
    });

    it('should show confirmation dialog before demoting', async () => {
      const user = userEvent.setup();
      useTenantStore.setState({ isPlatformAdmin: true });
      useAuthStore.setState({
        user: { sub: 'user-123', email: 'test@example.com', displayName: 'Test', tenantId: 'tenant-456' },
      });
      overrideUserHandler('user-001', true);

      renderPage('user-001');

      const demoteBtn = await screen.findByRole('button', { name: /demote from platform admin/i });
      await user.click(demoteBtn);

      expect(await screen.findByRole('heading', { name: /demote platform admin/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /confirm/i })).toBeInTheDocument();
    });
  });
});

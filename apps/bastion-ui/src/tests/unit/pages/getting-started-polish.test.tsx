import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerAuthCallbacks } from '@/lib/api-client';
import { GettingStartedPage } from '@/pages/admin/getting-started';
import * as copyUtils from '@/pages/admin/getting-started/copy-utils';
import { useTenantStore } from '@/stores/tenant-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  registerAuthCallbacks({
    getTokens: () => ({ accessToken: 'test-token', refreshToken: 'test-refresh' }),
    setTokens: vi.fn(),
    onAuthFailure: vi.fn(),
  });
  useTenantStore.setState({ currentTenantId: 'tenant-456' });
});
afterEach(() => {
  server.resetHandlers();
  useTenantStore.getState().clear();
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      { path: '/admin/getting-started', element: <GettingStartedPage /> },
      { path: '/admin/dashboard', element: <div>Dashboard Page</div> },
      { path: '/admin/clients/:id', element: <div>Client Detail Page</div> },
      { path: '/admin/users', element: <div>Users Page</div> },
      { path: '/admin/sessions', element: <div>Sessions Page</div> },
      { path: '/admin/roles', element: <div>Roles Page</div> },
    ],
    { initialEntries: ['/admin/getting-started'] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

/** Find the Back navigation button inside a step card (not the checklist items). */
function getBackButton(stepContainer: HTMLElement): HTMLElement {
  const allButtons = within(stepContainer).getAllByRole('button');
  const backBtn = allButtons.find(
    (btn) => btn.textContent?.trim() === 'Back',
  );
  if (!backBtn) throw new Error('Back button not found in step container');
  return backBtn;
}

describe('GettingStartedPage — polish tests', () => {
  describe('step 1: client list vs creation form', () => {
    it('should render creation form when no clients exist', async () => {
      server.use(
        http.get('/api/v1/admin/clients', () => {
          return HttpResponse.json({ data: [] });
        }),
      );
      renderPage();
      expect(await screen.findByLabelText('Name')).toBeInTheDocument();
      expect(screen.queryByText('Use existing')).not.toBeInTheDocument();
    });

    it('should render client list with radio-style selection when clients exist', async () => {
      renderPage();
      const option1 = await screen.findByTestId('client-option-client-001');
      const option2 = screen.getByTestId('client-option-client-002');
      expect(option1).toBeInTheDocument();
      expect(option2).toBeInTheDocument();
    });
  });

  describe('step 2: real credential values', () => {
    async function goToStep2() {
      const user = userEvent.setup();
      renderPage();
      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);
      return user;
    }

    it('should display real tenant ID from tenant store', async () => {
      await goToStep2();
      expect(screen.getByText('tenant-456')).toBeInTheDocument();
    });

    it('should display real client ID from selected client', async () => {
      await goToStep2();
      expect(screen.getByText('client-001')).toBeInTheDocument();
    });

    it('should show missing-value warning when client secret is not available', async () => {
      await goToStep2();
      expect(screen.getByTestId('missing-clientSecret')).toBeInTheDocument();
      expect(screen.getByText('Value not available — go back to Step 1')).toBeInTheDocument();
    });
  });

  describe('step 2: copy button functionality', () => {
    it('should call copyToClipboard with the correct tenant ID', async () => {
      const spy = vi.spyOn(copyUtils, 'copyToClipboard').mockResolvedValue(true);
      const user = userEvent.setup();
      renderPage();
      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);

      const copyBtn = screen.getByTestId('copy-tenantId');
      await user.click(copyBtn);
      expect(spy).toHaveBeenCalledWith('tenant-456');
      spy.mockRestore();
    });

    it('should call copyToClipboard with the correct client ID', async () => {
      const spy = vi.spyOn(copyUtils, 'copyToClipboard').mockResolvedValue(true);
      const user = userEvent.setup();
      renderPage();
      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);

      const copyBtn = screen.getByTestId('copy-clientId');
      await user.click(copyBtn);
      expect(spy).toHaveBeenCalledWith('client-001');
      spy.mockRestore();
    });
  });

  describe('step 4: code snippets contain interpolated IDs', () => {
    async function goToStep4() {
      const user = userEvent.setup();
      renderPage();
      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);
      const step2 = screen.getByTestId('step-2');
      await user.click(within(step2).getByRole('button', { name: /next/i }));
      await user.click(screen.getByRole('button', { name: /next/i }));
      return user;
    }

    it('should contain tenant-456 and client-001 in the React snippet', async () => {
      await goToStep4();
      const codeBlock = screen.getByText(/BastionProvider/);
      expect(codeBlock.textContent).toContain('tenant-456');
      expect(codeBlock.textContent).toContain('client-001');
    });

    it('should render a copy button for the code snippet', async () => {
      await goToStep4();
      expect(screen.getByTestId('copy-snippet-react')).toBeInTheDocument();
    });
  });

  describe('back/next navigation across all 5 steps', () => {
    it('should navigate forward through all steps and back to step 1', async () => {
      const user = userEvent.setup();
      renderPage();

      // Step 1 → Step 2
      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);
      expect(screen.getByTestId('step-2')).toBeInTheDocument();

      // Step 2 → Step 3
      const step2 = screen.getByTestId('step-2');
      await user.click(within(step2).getByRole('button', { name: /next/i }));
      expect(screen.getByTestId('step-3')).toBeInTheDocument();

      // Step 3 → Step 4
      const step3 = screen.getByTestId('step-3');
      await user.click(within(step3).getByRole('button', { name: /next/i }));
      expect(screen.getByTestId('step-4')).toBeInTheDocument();

      // Step 4 → Step 5
      const step4 = screen.getByTestId('step-4');
      await user.click(within(step4).getByRole('button', { name: /next/i }));
      expect(screen.getByTestId('step-5')).toBeInTheDocument();

      // Step 5 → Step 4 (Back) — use helper because "callback" in checklist also matches /back/i
      await user.click(getBackButton(screen.getByTestId('step-5')));
      expect(screen.getByTestId('step-4')).toBeInTheDocument();

      // Step 4 → Step 3 (Back)
      await user.click(getBackButton(screen.getByTestId('step-4')));
      expect(screen.getByTestId('step-3')).toBeInTheDocument();

      // Step 3 → Step 2 (Back)
      await user.click(getBackButton(screen.getByTestId('step-3')));
      expect(screen.getByTestId('step-2')).toBeInTheDocument();

      // Step 2 → Step 1 (Back)
      await user.click(getBackButton(screen.getByTestId('step-2')));
      expect(screen.getByTestId('step-1')).toBeInTheDocument();
    });
  });
});

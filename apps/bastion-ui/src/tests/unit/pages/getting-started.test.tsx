import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerAuthCallbacks } from '@/lib/api-client';
import { GettingStartedPage } from '@/pages/admin/getting-started';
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

describe('GettingStartedPage', () => {
  describe('page header', () => {
    it('should render the page title and description', () => {
      renderPage();
      expect(screen.getByText('Getting Started')).toBeInTheDocument();
      expect(
        screen.getByText('Set up authentication for your application in 5 steps.'),
      ).toBeInTheDocument();
    });

    it('should render the onboarding badge', () => {
      renderPage();
      expect(screen.getByText('Onboarding')).toBeInTheDocument();
    });
  });

  describe('wizard progress', () => {
    it('should render the progress indicator with all step labels', () => {
      renderPage();
      const progress = screen.getByTestId('wizard-progress');
      expect(progress).toBeInTheDocument();
      expect(within(progress).getByText('Create Client')).toBeInTheDocument();
      expect(within(progress).getByText('Your Credentials')).toBeInTheDocument();
      expect(within(progress).getByText('Install SDK')).toBeInTheDocument();
      expect(within(progress).getByText('Add Auth')).toBeInTheDocument();
      expect(within(progress).getByText('Test & Verify')).toBeInTheDocument();
    });

    it('should start on step 1', () => {
      renderPage();
      expect(screen.getByTestId('step-1')).toBeInTheDocument();
    });
  });

  describe('step 1: Create or Choose Client', () => {
    it('should render the step heading', async () => {
      renderPage();
      expect(
        await screen.findByText('Step 1: Create or Choose a Client'),
      ).toBeInTheDocument();
    });

    it('should display existing clients when available', async () => {
      renderPage();
      expect(await screen.findByText('Web App')).toBeInTheDocument();
      expect(screen.getByText('Mobile App')).toBeInTheDocument();
    });

    it('should show Use existing / Create new toggle when clients exist', async () => {
      renderPage();
      expect(await screen.findByText('Use existing')).toBeInTheDocument();
      expect(screen.getByText('Create new')).toBeInTheDocument();
    });

    it('should show the client form when no clients exist', async () => {
      server.use(
        http.get('/api/v1/admin/clients', () => {
          return HttpResponse.json({ data: [] });
        }),
      );
      renderPage();
      expect(await screen.findByLabelText('Name')).toBeInTheDocument();
    });

    it('should advance to step 2 when selecting an existing client', async () => {
      const user = userEvent.setup();
      renderPage();

      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);

      expect(screen.getByTestId('step-2')).toBeInTheDocument();
    });
  });

  describe('step 2: Your Credentials', () => {
    async function goToStep2() {
      const user = userEvent.setup();
      renderPage();
      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);
      return user;
    }

    it('should display tenant ID, client ID, and client secret labels', async () => {
      await goToStep2();
      expect(screen.getByText('Tenant ID')).toBeInTheDocument();
      expect(screen.getByText('Client ID')).toBeInTheDocument();
      expect(screen.getByText('Client Secret')).toBeInTheDocument();
    });

    it('should display the actual tenant ID value', async () => {
      await goToStep2();
      expect(screen.getByText('tenant-456')).toBeInTheDocument();
    });

    it('should display the actual client ID value', async () => {
      await goToStep2();
      expect(screen.getByText('client-001')).toBeInTheDocument();
    });

    it('should render copy buttons for each credential with a value', async () => {
      await goToStep2();
      expect(screen.getByTestId('copy-tenantId')).toBeInTheDocument();
      expect(screen.getByTestId('copy-clientId')).toBeInTheDocument();
    });

    it('should navigate to step 3 when clicking Next', async () => {
      const user = await goToStep2();
      const nextButton = screen.getByRole('button', { name: /next/i });
      await user.click(nextButton);
      expect(screen.getByTestId('step-3')).toBeInTheDocument();
    });

    it('should navigate back to step 1 when clicking Back', async () => {
      const user = await goToStep2();
      const backButton = screen.getByRole('button', { name: /back/i });
      await user.click(backButton);
      expect(screen.getByTestId('step-1')).toBeInTheDocument();
    });
  });

  describe('step 3: Install SDK', () => {
    async function goToStep3() {
      const user = userEvent.setup();
      renderPage();
      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);
      const nextButton = screen.getByRole('button', { name: /next/i });
      await user.click(nextButton);
      return user;
    }

    it('should display the step heading', async () => {
      await goToStep3();
      expect(screen.getByText('Step 3: Install the SDK')).toBeInTheDocument();
    });

    it('should render npm, pnpm, and yarn tabs', async () => {
      await goToStep3();
      expect(screen.getByRole('tab', { name: 'npm' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'pnpm' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'yarn' })).toBeInTheDocument();
    });

    it('should show npm install command by default', async () => {
      await goToStep3();
      expect(screen.getByText('npm install @bastion/auth-sdk')).toBeInTheDocument();
    });

    it('should switch to pnpm command when pnpm tab is clicked', async () => {
      const user = await goToStep3();
      await user.click(screen.getByRole('tab', { name: 'pnpm' }));
      expect(screen.getByText('pnpm add @bastion/auth-sdk')).toBeInTheDocument();
    });

    it('should switch to yarn command when yarn tab is clicked', async () => {
      const user = await goToStep3();
      await user.click(screen.getByRole('tab', { name: 'yarn' }));
      expect(screen.getByText('yarn add @bastion/auth-sdk')).toBeInTheDocument();
    });

    it('should navigate to step 4 when clicking Next', async () => {
      const user = await goToStep3();
      const nextButton = screen.getByRole('button', { name: /next/i });
      await user.click(nextButton);
      expect(screen.getByTestId('step-4')).toBeInTheDocument();
    });

    it('should navigate back to step 2 when clicking Back', async () => {
      const user = await goToStep3();
      const backButton = screen.getByRole('button', { name: /back/i });
      await user.click(backButton);
      expect(screen.getByTestId('step-2')).toBeInTheDocument();
    });
  });

  describe('step 4: Add Auth', () => {
    async function goToStep4() {
      const user = userEvent.setup();
      renderPage();
      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);
      // Step 2 → 3
      await user.click(screen.getByRole('button', { name: /next/i }));
      // Step 3 → 4
      await user.click(screen.getByRole('button', { name: /next/i }));
      return user;
    }

    it('should display the step heading', async () => {
      await goToStep4();
      expect(screen.getByText('Step 4: Add Authentication')).toBeInTheDocument();
    });

    it('should render framework tabs', async () => {
      await goToStep4();
      expect(screen.getByRole('tab', { name: 'React' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Next.js' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Fastify' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Express' })).toBeInTheDocument();
    });

    it('should show React code snippet by default with actual tenant and client IDs', async () => {
      await goToStep4();
      const codeBlock = screen.getByText(/BastionProvider/);
      expect(codeBlock).toBeInTheDocument();
      expect(codeBlock.textContent).toContain('tenant-456');
      expect(codeBlock.textContent).toContain('client-001');
    });

    it('should show Next.js snippet when Next.js tab is clicked', async () => {
      const user = await goToStep4();
      await user.click(screen.getByRole('tab', { name: 'Next.js' }));
      expect(screen.getByText(/withAuth/)).toBeInTheDocument();
    });

    it('should navigate to step 5 when clicking Next', async () => {
      const user = await goToStep4();
      const nextButton = screen.getByRole('button', { name: /next/i });
      await user.click(nextButton);
      expect(screen.getByTestId('step-5')).toBeInTheDocument();
    });
  });

  describe('step 5: Test & Verify', () => {
    async function goToStep5() {
      const user = userEvent.setup();
      renderPage();
      const option = await screen.findByTestId('client-option-client-001');
      await user.click(option);
      // Step 2 → 3
      await user.click(screen.getByRole('button', { name: /next/i }));
      // Step 3 → 4
      await user.click(screen.getByRole('button', { name: /next/i }));
      // Step 4 → 5
      await user.click(screen.getByRole('button', { name: /next/i }));
      return user;
    }

    it('should display the step heading', async () => {
      await goToStep5();
      expect(screen.getByText('Step 5: Test & Verify')).toBeInTheDocument();
    });

    it('should render all checklist items', async () => {
      await goToStep5();
      expect(screen.getByText('SDK installed and configured')).toBeInTheDocument();
      expect(screen.getByText('Sign-in flow works')).toBeInTheDocument();
      expect(screen.getByText('Token refresh works')).toBeInTheDocument();
      expect(screen.getByText('Protected routes secured')).toBeInTheDocument();
      expect(screen.getByText('Sign-out clears session')).toBeInTheDocument();
    });

    it('should toggle checklist item when clicked', async () => {
      const user = await goToStep5();
      const firstItem = screen.getByTestId('checklist-item-0');
      await user.click(firstItem);
      // After toggling, the label should have line-through style (checked)
      expect(within(firstItem).getByText('SDK installed and configured')).toHaveClass(
        'line-through',
      );
    });

    it('should show completion message when all items are checked', async () => {
      const user = await goToStep5();
      for (let i = 0; i < 5; i++) {
        await user.click(screen.getByTestId(`checklist-item-${i}`));
      }
      expect(
        screen.getByText("You're all set! Your integration is complete."),
      ).toBeInTheDocument();
    });

    it('should render useful links including View your users and View sessions', async () => {
      await goToStep5();
      expect(screen.getByText('View your users')).toBeInTheDocument();
      expect(screen.getByText('View sessions')).toBeInTheDocument();
      expect(screen.getByText('Client Settings')).toBeInTheDocument();
      expect(screen.getByText('Configure Roles')).toBeInTheDocument();
    });

    it('should render Go to Dashboard link', async () => {
      await goToStep5();
      expect(screen.getByText('Go to Dashboard')).toBeInTheDocument();
    });
  });
});

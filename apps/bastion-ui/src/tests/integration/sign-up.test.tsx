import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SignUpPage } from '@/pages/auth/sign-up';
import { useAuthStore } from '@/stores/auth-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
});
afterAll(() => server.close());

function renderSignUpPage() {
  const router = createMemoryRouter(
    [
      { path: '/sign-up', element: <SignUpPage /> },
      { path: '/admin/getting-started', element: <div>Getting Started</div> },
      { path: '/sign-in', element: <div>Sign In</div> },
    ],
    { initialEntries: ['/sign-up'] },
  );
  return render(
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>,
  );
}

describe('SignUpPage', () => {
  it('should render the sign-up card with title and form', () => {
    renderSignUpPage();

    expect(screen.getByText('Create Your Organization')).toBeInTheDocument();
    expect(screen.getByText("Start managing your application's authentication")).toBeInTheDocument();
    expect(screen.getByLabelText('Organization name')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('At least 12 characters')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm password')).toBeInTheDocument();
  });

  it('should navigate to getting-started on successful registration', async () => {
    const user = userEvent.setup();
    renderSignUpPage();

    await user.type(screen.getByLabelText('Organization name'), 'Test Org');
    await user.type(screen.getByLabelText('Email'), 'test@example.com');
    await user.type(screen.getByLabelText('Display name'), 'Test User');
    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'securePassword123');
    await user.type(screen.getByLabelText('Confirm password'), 'securePassword123');
    await user.click(screen.getByRole('button', { name: /create organization/i }));

    expect(await screen.findByText('Getting Started')).toBeInTheDocument();
  });

  it('should show error when passwords do not match', async () => {
    const user = userEvent.setup();
    renderSignUpPage();

    await user.type(screen.getByLabelText('Organization name'), 'Test Org');
    await user.type(screen.getByLabelText('Email'), 'test@example.com');
    await user.type(screen.getByLabelText('Display name'), 'Test User');
    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'securePassword123');
    await user.type(screen.getByLabelText('Confirm password'), 'differentPassword');
    await user.click(screen.getByRole('button', { name: /create organization/i }));

    await waitFor(() => {
      expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    });
  });

  it('should show link to sign-in page', () => {
    renderSignUpPage();
    expect(screen.getByText('Sign in')).toBeInTheDocument();
  });
});

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SignInPage } from '@/pages/auth/sign-in';
import { useAuthStore } from '@/stores/auth-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
});
afterAll(() => server.close());

function renderSignInPage() {
  useAuthStore.setState({ isLoading: false, isAuthenticated: false });

  const router = createMemoryRouter(
    [
      { path: '/sign-in', element: <SignInPage /> },
      { path: '/admin/dashboard', element: <div>Dashboard</div> },
      { path: '/mfa/challenge', element: <div>MFA Challenge</div> },
    ],
    { initialEntries: ['/sign-in'] },
  );
  return render(
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>,
  );
}

describe('SignInPage', () => {
  it('should render the sign-in card with title and form', () => {
    renderSignInPage();

    expect(screen.getByText('Sign in to Bastion')).toBeInTheDocument();
    expect(screen.getByText('Enter your credentials')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter your password')).toBeInTheDocument();
  });

  it('should redirect to dashboard if already authenticated', () => {
    useAuthStore.setState({ isLoading: false, isAuthenticated: true });

    const router = createMemoryRouter(
      [
        { path: '/sign-in', element: <SignInPage /> },
        { path: '/admin/dashboard', element: <div>Dashboard</div> },
      ],
      { initialEntries: ['/sign-in'] },
    );
    render(<RouterProvider router={router} />);

    expect(screen.queryByText('Sign in to Bastion')).not.toBeInTheDocument();
  });

  it('should navigate to dashboard on successful sign-in', async () => {
    const user = userEvent.setup();
    renderSignInPage();

    await user.type(screen.getByLabelText('Email'), 'test@example.com');
    await user.type(screen.getByPlaceholderText('Enter your password'), 'password123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
  });

  it('should show validation errors when fields are empty', async () => {
    const user = userEvent.setup();
    renderSignInPage();

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    });
  });

  it('should navigate to /mfa/challenge when MFA is required', async () => {
    const user = userEvent.setup();
    renderSignInPage();

    await user.type(screen.getByLabelText('Email'), 'mfa@example.com');
    await user.type(screen.getByPlaceholderText('Enter your password'), 'password123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('MFA Challenge')).toBeInTheDocument();
  });

  it('should show error toast on failed sign-in', async () => {
    const user = userEvent.setup();
    renderSignInPage();

    await user.type(screen.getByLabelText('Email'), 'test@example.com');
    await user.type(screen.getByPlaceholderText('Enter your password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid credentials/i)).toBeInTheDocument();
    });
  });
});

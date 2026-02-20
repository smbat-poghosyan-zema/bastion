import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SignInForm } from '@/components/forms/sign-in-form';
import { useAuthStore } from '@/stores/auth-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
});
afterAll(() => server.close());

function renderSignInForm() {
  const router = createMemoryRouter(
    [
      { path: '/sign-in', element: <SignInForm /> },
      { path: '/admin/dashboard', element: <div>Dashboard</div> },
      { path: '/mfa/challenge', element: <div>MFA Challenge</div> },
      { path: '/password-reset', element: <div>Password Reset</div> },
      { path: '/sign-up', element: <div>Sign Up</div> },
    ],
    { initialEntries: ['/sign-in'] },
  );
  return render(<RouterProvider router={router} />);
}

describe('SignInForm', () => {
  it('should render email and password fields', () => {
    renderSignInForm();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter your password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('should show validation errors for empty fields', async () => {
    const user = userEvent.setup();
    renderSignInForm();

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/invalid/i)).toBeInTheDocument();
  });

  it('should toggle password visibility', async () => {
    const user = userEvent.setup();
    renderSignInForm();

    const passwordInput = screen.getByPlaceholderText('Enter your password');
    expect(passwordInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByLabelText('Show password'));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByLabelText('Hide password'));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('should render links to forgot password and sign up', () => {
    renderSignInForm();
    expect(screen.getByText('Forgot password?')).toBeInTheDocument();
    expect(screen.getByText('Create account')).toBeInTheDocument();
  });
});

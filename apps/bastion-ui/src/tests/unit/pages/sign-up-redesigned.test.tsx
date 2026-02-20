import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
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

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: '/sign-up', element: <SignUpPage /> },
      { path: '/sign-in', element: <div>Sign In Page</div> },
      { path: '/admin/getting-started', element: <div>Getting Started</div> },
    ],
    { initialEntries: ['/sign-up'] },
  );
  return render(<RouterProvider router={router} />);
}

describe('SignUpPage (redesigned)', () => {
  it('should render "Create Your Organization" title', () => {
    renderPage();
    expect(screen.getByText('Create Your Organization')).toBeInTheDocument();
  });

  it('should render the updated description', () => {
    renderPage();
    expect(screen.getByText("Start managing your application's authentication")).toBeInTheDocument();
  });

  it('should render RegisterTenantForm instead of SignUpForm', () => {
    renderPage();
    // RegisterTenantForm has "Organization name" field; SignUpForm did not
    expect(screen.getByLabelText('Organization name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create organization/i })).toBeInTheDocument();
  });

  it('should render "Already have an account?" link pointing to /sign-in', () => {
    renderPage();
    expect(screen.getByText('Already have an account?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/sign-in');
  });
});

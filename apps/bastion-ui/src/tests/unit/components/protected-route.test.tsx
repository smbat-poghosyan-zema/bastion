import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { ProtectedRoute } from '@/components/layout/protected-route';
import { useAuthStore } from '@/stores/auth-store';

afterEach(() => {
  useAuthStore.getState().clearAuth();
});

function renderWithRouter(authState: Partial<ReturnType<typeof useAuthStore.getState>>) {
  useAuthStore.setState(authState);

  const router = createMemoryRouter(
    [
      {
        element: <ProtectedRoute />,
        children: [
          {
            path: '/admin',
            element: <div>Protected Content</div>,
          },
        ],
      },
      {
        path: '/sign-in',
        element: <div>Sign In Page</div>,
      },
    ],
    { initialEntries: ['/admin'] },
  );

  return render(<RouterProvider router={router} />);
}

describe('ProtectedRoute', () => {
  it('should show loading spinner when isLoading is true', () => {
    renderWithRouter({ isLoading: true, isAuthenticated: false });
    // The spinner is an SVG with animate-spin class
    const spinner = document.querySelector('.animate-spin');
    expect(spinner).toBeTruthy();
  });

  it('should redirect to /sign-in when not authenticated', async () => {
    renderWithRouter({ isLoading: false, isAuthenticated: false });
    expect(await screen.findByText('Sign In Page')).toBeInTheDocument();
  });

  it('should render children when authenticated', async () => {
    renderWithRouter({ isLoading: false, isAuthenticated: true });
    expect(await screen.findByText('Protected Content')).toBeInTheDocument();
  });
});

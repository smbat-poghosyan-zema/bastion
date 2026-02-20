import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { ProtectedRoute } from '@/components/protected-route';

let mockState = { isAuthenticated: false, isLoading: false };

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (s: typeof mockState) => unknown) => selector(mockState),
}));

function renderWithRouter(initialEntries: string[] = ['/protected']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/protected" element={<p>Protected Content</p>} />
        </Route>
        <Route path="/sign-in" element={<p>Sign In Page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProtectedRoute', () => {
  it('should show loading state when isLoading is true', () => {
    mockState = { isAuthenticated: false, isLoading: true };
    renderWithRouter();
    expect(screen.getByTestId('auth-loading')).toBeInTheDocument();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  it('should redirect to /sign-in when not authenticated', () => {
    mockState = { isAuthenticated: false, isLoading: false };
    renderWithRouter();
    expect(screen.getByText('Sign In Page')).toBeInTheDocument();
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
  });

  it('should render children when authenticated', () => {
    mockState = { isAuthenticated: true, isLoading: false };
    renderWithRouter();
    expect(screen.getByText('Protected Content')).toBeInTheDocument();
    expect(screen.queryByText('Sign In Page')).not.toBeInTheDocument();
  });
});

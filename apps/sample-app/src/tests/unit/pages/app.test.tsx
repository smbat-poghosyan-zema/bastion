import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { App } from '@/app';

let configState = { isConfigured: true };
let authState = { isAuthenticated: true, isLoading: false };

vi.mock('@/stores/config-store', () => ({
  useConfigStore: (selector: (s: typeof configState) => unknown) => selector(configState),
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (s: typeof authState) => unknown) => selector(authState),
}));

vi.mock('@/pages/dashboard', () => ({
  DashboardPage: () => <div>Dashboard Page</div>,
}));

vi.mock('@/pages/profile', () => ({
  ProfilePage: () => <div>Profile Page</div>,
}));

vi.mock('@/pages/setup', () => ({
  SetupPage: () => <div>Setup Page</div>,
}));

vi.mock('@/pages/sign-in', () => ({
  SignInPage: () => <div>Sign In Page</div>,
}));

vi.mock('@/pages/sign-up', () => ({
  SignUpPage: () => <div>Sign Up Page</div>,
}));

function renderApp(initialEntries: string[]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>,
  );
}

describe('App', () => {
  it('should render setup page at /setup', () => {
    renderApp(['/setup']);
    expect(screen.getByText('Setup Page')).toBeInTheDocument();
  });

  it('should render sign-in page at /sign-in', () => {
    renderApp(['/sign-in']);
    expect(screen.getByText('Sign In Page')).toBeInTheDocument();
  });

  it('should render sign-up page at /sign-up', () => {
    renderApp(['/sign-up']);
    expect(screen.getByText('Sign Up Page')).toBeInTheDocument();
  });

  it('should render dashboard page at /dashboard when authenticated', () => {
    authState = { isAuthenticated: true, isLoading: false };
    renderApp(['/dashboard']);
    expect(screen.getByText('Dashboard Page')).toBeInTheDocument();
  });

  it('should redirect to /sign-in from /dashboard when not authenticated', () => {
    authState = { isAuthenticated: false, isLoading: false };
    renderApp(['/dashboard']);
    expect(screen.getByText('Sign In Page')).toBeInTheDocument();
  });

  it('should redirect to /dashboard from / when configured', () => {
    configState = { isConfigured: true };
    authState = { isAuthenticated: true, isLoading: false };
    renderApp(['/']);
    expect(screen.getByText('Dashboard Page')).toBeInTheDocument();
  });

  it('should redirect to /setup from / when not configured', () => {
    configState = { isConfigured: false };
    renderApp(['/']);
    expect(screen.getByText('Setup Page')).toBeInTheDocument();
  });

  it('should redirect unknown routes using RootRedirect', () => {
    configState = { isConfigured: true };
    authState = { isAuthenticated: true, isLoading: false };
    renderApp(['/unknown-route']);
    expect(screen.getByText('Dashboard Page')).toBeInTheDocument();
  });
});

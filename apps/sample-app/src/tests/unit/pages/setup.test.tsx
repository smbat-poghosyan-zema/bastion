import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SetupPage } from '@/pages/setup';
import { useAuthStore } from '@/stores/auth-store';
import { useConfigStore } from '@/stores/config-store';

vi.mock('@/lib/auth-client', () => ({
  getAuthClient: vi.fn(),
  resetAuthClient: vi.fn(),
}));

vi.mock('@/lib/api-client', () => ({
  registerAuthCallbacks: vi.fn(),
  setLoggingOut: vi.fn(),
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

function renderSetup(): ReturnType<typeof render> {
  return render(
    <MemoryRouter>
      <SetupPage />
    </MemoryRouter>,
  );
}

describe('SetupPage', () => {
  beforeEach(() => {
    localStorage.clear();
    useConfigStore.setState({
      tenantId: '',
      clientId: '',
      apiBaseUrl: '',
      isConfigured: false,
    });
    useAuthStore.setState({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
      isLoading: false,
    });
    mockNavigate.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('should render the setup form with all fields', () => {
    renderSetup();

    expect(screen.getByText('Connect to Bastion')).toBeInTheDocument();
    expect(screen.getByLabelText(/Tenant ID/)).toBeInTheDocument();
    expect(screen.getByLabelText('Client ID')).toBeInTheDocument();
    expect(screen.getByLabelText('API Base URL')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save & Connect/ })).toBeInTheDocument();
  });

  it('should not show Reset button when not configured', () => {
    renderSetup();

    expect(screen.queryByRole('button', { name: /Reset Configuration/ })).not.toBeInTheDocument();
  });

  it('should show Reset button when configured', () => {
    useConfigStore.setState({ isConfigured: true, tenantId: 'test-tenant' });
    renderSetup();

    expect(screen.getByRole('button', { name: /Reset Configuration/ })).toBeInTheDocument();
  });

  it('should show error when submitting with empty tenant ID', () => {
    renderSetup();

    // WHY: Use fireEvent.submit to bypass HTML5 required validation in jsdom
    const form = screen.getByRole('button', { name: /Save & Connect/ }).closest('form');
    fireEvent.submit(form!);

    expect(screen.getByText('Tenant ID is required.')).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('should save config and navigate to sign-in on valid submit', () => {
    renderSetup();

    fireEvent.change(screen.getByLabelText(/Tenant ID/), { target: { value: 'my-tenant' } });
    fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: 'my-client' } });
    fireEvent.change(screen.getByLabelText('API Base URL'), { target: { value: 'https://auth.example.com' } });

    fireEvent.click(screen.getByRole('button', { name: /Save & Connect/ }));

    const state = useConfigStore.getState();
    expect(state.tenantId).toBe('my-tenant');
    expect(state.clientId).toBe('my-client');
    expect(state.apiBaseUrl).toBe('https://auth.example.com');
    expect(state.isConfigured).toBe(true);

    expect(mockNavigate).toHaveBeenCalledWith('/sign-in');
  });

  it('should clear auth state when saving config', () => {
    useAuthStore.setState({
      accessToken: 'some-token',
      refreshToken: 'some-refresh',
      user: { sub: '1', email: 'a@b.com', displayName: 'A', tenantId: 't1' },
      isAuthenticated: true,
    });

    renderSetup();

    fireEvent.change(screen.getByLabelText(/Tenant ID/), { target: { value: 'new-tenant' } });
    fireEvent.click(screen.getByRole('button', { name: /Save & Connect/ }));

    const authState = useAuthStore.getState();
    expect(authState.isAuthenticated).toBe(false);
    expect(authState.accessToken).toBeNull();
  });

  it('should pre-populate form fields with existing config', () => {
    useConfigStore.setState({
      tenantId: 'existing-tenant',
      clientId: 'existing-client',
      apiBaseUrl: 'https://existing.example.com',
      isConfigured: true,
    });

    renderSetup();

    expect(screen.getByLabelText(/Tenant ID/)).toHaveValue('existing-tenant');
    expect(screen.getByLabelText('Client ID')).toHaveValue('existing-client');
    expect(screen.getByLabelText('API Base URL')).toHaveValue('https://existing.example.com');
  });

  it('should reset form fields when Reset Configuration is clicked', () => {
    useConfigStore.setState({
      tenantId: 'custom-tenant',
      clientId: 'custom-client',
      apiBaseUrl: 'https://custom.example.com',
      isConfigured: true,
    });

    renderSetup();

    fireEvent.click(screen.getByRole('button', { name: /Reset Configuration/ }));

    const state = useConfigStore.getState();
    expect(state.clientId).toBe('');
    expect(state.apiBaseUrl).toBe('');
  });

  it('should trim whitespace from form values before saving', () => {
    renderSetup();

    fireEvent.change(screen.getByLabelText(/Tenant ID/), { target: { value: '  my-tenant  ' } });
    fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: '  my-client  ' } });
    fireEvent.change(screen.getByLabelText('API Base URL'), { target: { value: '  https://example.com  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save & Connect/ }));

    const state = useConfigStore.getState();
    expect(state.tenantId).toBe('my-tenant');
    expect(state.clientId).toBe('my-client');
    expect(state.apiBaseUrl).toBe('https://example.com');
  });
});

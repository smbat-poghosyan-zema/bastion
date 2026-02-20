import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SignUpPage } from '@/pages/sign-up';

const mockSignUp = vi.fn().mockResolvedValue(undefined);
const mockNavigate = vi.fn();

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (s: { signUp: typeof mockSignUp }) => unknown) =>
    selector({ signUp: mockSignUp }),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

function renderPage() {
  return render(
    <MemoryRouter>
      <SignUpPage />
    </MemoryRouter>,
  );
}

describe('SignUpPage', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should render the sign-up form', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'Sign Up' })).toBeInTheDocument();
    expect(screen.getByLabelText('Display Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign Up' })).toBeInTheDocument();
  });

  it('should show link to sign-in page', () => {
    renderPage();
    expect(screen.getByText('Sign In')).toBeInTheDocument();
  });

  it('should call signUp and navigate on successful submit', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Display Name'), 'John Doe');
    await user.type(screen.getByLabelText('Email'), 'john@example.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Sign Up' }));

    await waitFor(() => {
      expect(mockSignUp).toHaveBeenCalledWith('john@example.com', 'password123', 'John Doe');
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('should display error message on failed sign-up', async () => {
    mockSignUp.mockRejectedValueOnce(new Error('Email already exists'));
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Display Name'), 'John');
    await user.type(screen.getByLabelText('Email'), 'existing@example.com');
    await user.type(screen.getByLabelText('Password'), 'password');
    await user.click(screen.getByRole('button', { name: 'Sign Up' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Email already exists');
    });
  });

  it('should show generic error for non-Error rejections', async () => {
    mockSignUp.mockRejectedValueOnce('oops');
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Display Name'), 'Jane');
    await user.type(screen.getByLabelText('Email'), 'jane@example.com');
    await user.type(screen.getByLabelText('Password'), 'password');
    await user.click(screen.getByRole('button', { name: 'Sign Up' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Sign up failed');
    });
  });

  it('should show submitting state while request is in progress', async () => {
    let resolveSignUp: () => void;
    mockSignUp.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveSignUp = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Display Name'), 'Test');
    await user.type(screen.getByLabelText('Email'), 'test@example.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Sign Up' }));

    expect(screen.getByRole('button')).toHaveTextContent('Creating account');
    expect(screen.getByRole('button')).toBeDisabled();

    resolveSignUp!();
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalled();
    });
  });
});

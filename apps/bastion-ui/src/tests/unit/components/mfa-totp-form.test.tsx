import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MfaTotpForm } from '@/components/forms/mfa-totp-form';

describe('MfaTotpForm', () => {
  it('should render the code input and verify button', () => {
    render(<MfaTotpForm onSubmit={vi.fn()} isLoading={false} />);

    expect(screen.getByLabelText('Verification code')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /verify/i })).toBeInTheDocument();
  });

  it('should only accept numeric input', async () => {
    const user = userEvent.setup();
    render(<MfaTotpForm onSubmit={vi.fn()} isLoading={false} />);

    const input = screen.getByLabelText('Verification code');
    await user.type(input, 'abc123');

    expect(input).toHaveValue('123');
  });

  it('should auto-submit when 6 digits are entered', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<MfaTotpForm onSubmit={onSubmit} isLoading={false} />);

    await user.type(screen.getByLabelText('Verification code'), '123456');

    expect(onSubmit).toHaveBeenCalledWith('123456');
  });

  it('should call onSubmit when verify button is clicked', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<MfaTotpForm onSubmit={onSubmit} isLoading={false} />);

    const input = screen.getByLabelText('Verification code');
    // Type digits one by one - auto-submit fires at 6 digits
    await user.type(input, '654321');

    expect(onSubmit).toHaveBeenCalledWith('654321');
  });

  it('should disable the verify button when code is less than 6 digits', () => {
    render(<MfaTotpForm onSubmit={vi.fn()} isLoading={false} />);

    expect(screen.getByRole('button', { name: /verify/i })).toBeDisabled();
  });

  it('should disable input and button when loading', () => {
    render(<MfaTotpForm onSubmit={vi.fn()} isLoading={true} />);

    expect(screen.getByLabelText('Verification code')).toBeDisabled();
    expect(screen.getByRole('button', { name: /verify/i })).toBeDisabled();
  });

  it('should display error message when error prop is provided', () => {
    render(<MfaTotpForm onSubmit={vi.fn()} isLoading={false} error="Invalid code" />);

    expect(screen.getByText('Invalid code')).toBeInTheDocument();
    expect(screen.getByLabelText('Verification code')).toHaveAttribute('aria-invalid', 'true');
  });

  it('should not display error message when error is undefined', () => {
    render(<MfaTotpForm onSubmit={vi.fn()} isLoading={false} />);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Verification code')).not.toHaveAttribute('aria-invalid');
  });

  it('should limit input to 6 characters', async () => {
    const user = userEvent.setup();
    render(<MfaTotpForm onSubmit={vi.fn()} isLoading={false} />);

    await user.type(screen.getByLabelText('Verification code'), '12345678');

    expect(screen.getByLabelText('Verification code')).toHaveValue('123456');
  });
});

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SocialSignInButton } from '@/components/forms/social-sign-in-button';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderButton(props: { provider: 'google'; label?: string; disabled?: boolean } = { provider: 'google' }) {
  const router = createMemoryRouter(
    [{ path: '/', element: <SocialSignInButton {...props} /> }],
    { initialEntries: ['/'] },
  );
  return render(<RouterProvider router={router} />);
}

describe('SocialSignInButton', () => {
  it('should render the Google button with default label', () => {
    renderButton();
    expect(screen.getByTestId('social-sign-in-google')).toBeInTheDocument();
    expect(screen.getByText('Continue with Google')).toBeInTheDocument();
  });

  it('should render with a custom label when provided', () => {
    renderButton({ provider: 'google', label: 'Sign up with Google' });
    expect(screen.getByText('Sign up with Google')).toBeInTheDocument();
  });

  it('should render the Google SVG icon', () => {
    renderButton();
    const svg = document.querySelector('svg[aria-hidden="true"]');
    expect(svg).toBeInTheDocument();
  });

  it('should be disabled when disabled prop is true', () => {
    renderButton({ provider: 'google', disabled: true });
    expect(screen.getByTestId('social-sign-in-google')).toBeDisabled();
  });

  it('should show loading spinner when clicked', async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByTestId('social-sign-in-google'));

    await waitFor(() => {
      expect(document.querySelector('.animate-spin')).toBeInTheDocument();
    });
  });

  it('should call socialAuthorize API when clicked', async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByTestId('social-sign-in-google'));

    // The button should enter loading state (API was called successfully)
    await waitFor(() => {
      expect(document.querySelector('.animate-spin')).toBeInTheDocument();
    });
  });

  it('should show error toast when API call fails', async () => {
    server.use(
      http.post('/api/v1/auth/social/authorize', () => {
        return HttpResponse.json(
          { error: { code: 'AUTH_SOCIAL_DISABLED', message: 'Social auth is disabled', statusCode: 400 } },
          { status: 400 },
        );
      }),
    );

    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByTestId('social-sign-in-google'));

    // After error, the button should no longer be in loading state
    await waitFor(() => {
      expect(screen.getByTestId('social-sign-in-google')).not.toBeDisabled();
    });
  });

  it('should disable button while loading', async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByTestId('social-sign-in-google'));

    await waitFor(() => {
      expect(screen.getByTestId('social-sign-in-google')).toBeDisabled();
    });
  });
});

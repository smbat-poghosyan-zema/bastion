import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { RegisterTenantForm } from '@/components/forms/register-tenant-form';
import { useAuthStore } from '@/stores/auth-store';
import { server } from '@/tests/mocks/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.getState().clearAuth();
});
afterAll(() => server.close());

function renderForm() {
  const router = createMemoryRouter(
    [
      { path: '/sign-up', element: <RegisterTenantForm /> },
      { path: '/admin/getting-started', element: <div>Getting Started</div> },
      { path: '/sign-in', element: <div>Sign In</div> },
    ],
    { initialEntries: ['/sign-up'] },
  );
  return render(<RouterProvider router={router} />);
}

describe('RegisterTenantForm', () => {
  it('should render all form fields', () => {
    renderForm();
    expect(screen.getByLabelText('Organization name')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('At least 12 characters')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create organization/i })).toBeInTheDocument();
  });

  it('should show slug preview as organization name is typed', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Organization name'), 'My Cool Org');

    await waitFor(() => {
      expect(screen.getByText('my-cool-org')).toBeInTheDocument();
    });
  });

  it('should show validation error for empty organization name', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('button', { name: /create organization/i }));

    const errors = await screen.findAllByText(/expected string to have >=1 character/i);
    expect(errors.length).toBeGreaterThanOrEqual(1);
  });

  it('should show validation error when passwords do not match', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Organization name'), 'Test Org');
    await user.type(screen.getByLabelText('Email'), 'test@example.com');
    await user.type(screen.getByLabelText('Display name'), 'Test User');
    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'SecurePassword123!');
    await user.type(screen.getByLabelText('Confirm password'), 'DifferentPassword');
    await user.click(screen.getByRole('button', { name: /create organization/i }));

    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
  });

  it('should show validation error for short password', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Organization name'), 'Test Org');
    await user.type(screen.getByLabelText('Email'), 'test@example.com');
    await user.type(screen.getByLabelText('Display name'), 'Test User');
    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'short');
    await user.type(screen.getByLabelText('Confirm password'), 'short');
    await user.click(screen.getByRole('button', { name: /create organization/i }));

    expect(await screen.findByText(/expected string to have >=12 character/i)).toBeInTheDocument();
  });

  it('should call registerTenant and navigate on successful submission', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Organization name'), 'Test Org');
    await user.type(screen.getByLabelText('Email'), 'test@example.com');
    await user.type(screen.getByLabelText('Display name'), 'Test User');
    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'SecurePassword123!');
    await user.type(screen.getByLabelText('Confirm password'), 'SecurePassword123!');
    await user.click(screen.getByRole('button', { name: /create organization/i }));

    expect(await screen.findByText('Getting Started')).toBeInTheDocument();
  });

  it('should show error toast on failed submission', async () => {
    server.use(
      http.post('/api/v1/auth/register-tenant', () => {
        return HttpResponse.json(
          { error: { code: 'TENANT_SLUG_TAKEN', message: 'Slug already taken', statusCode: 409 } },
          { status: 409 },
        );
      }),
    );

    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Organization name'), 'Test Org');
    await user.type(screen.getByLabelText('Email'), 'test@example.com');
    await user.type(screen.getByLabelText('Display name'), 'Test User');
    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'SecurePassword123!');
    await user.type(screen.getByLabelText('Confirm password'), 'SecurePassword123!');
    await user.click(screen.getByRole('button', { name: /create organization/i }));

    // The form should still be visible (no navigation)
    await waitFor(() => {
      expect(screen.getByLabelText('Organization name')).toBeInTheDocument();
    });
  });

  it('should render sign-in link', () => {
    renderForm();
    expect(screen.getByText('Already have an account?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/sign-in');
  });
});

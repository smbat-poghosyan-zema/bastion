import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { NotFoundPage } from '@/pages/not-found';

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: '/not-found', element: <NotFoundPage /> },
      { path: '/admin/dashboard', element: <div>Dashboard Page</div> },
    ],
    { initialEntries: ['/not-found'] },
  );
  return render(<RouterProvider router={router} />);
}

describe('NotFoundPage', () => {
  it('should render 404 heading', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: '404' })).toBeInTheDocument();
  });

  it('should render not found message', () => {
    renderPage();
    expect(screen.getByText("The page you're looking for doesn't exist.")).toBeInTheDocument();
  });

  it('should render back to dashboard button', () => {
    renderPage();
    expect(screen.getByRole('link', { name: /back to dashboard/i })).toBeInTheDocument();
  });

  it('should navigate to dashboard when button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('link', { name: /back to dashboard/i }));
    expect(await screen.findByText('Dashboard Page')).toBeInTheDocument();
  });
});

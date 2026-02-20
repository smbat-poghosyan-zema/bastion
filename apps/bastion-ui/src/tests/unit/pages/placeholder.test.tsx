import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SessionsListPage } from '@/pages/placeholder';

describe('PlaceholderPage', () => {
  it('should render Sessions placeholder page with title', () => {
    render(<SessionsListPage />);
    expect(screen.getByText('Sessions')).toBeInTheDocument();
  });

  it('should render Sessions placeholder page with description', () => {
    render(<SessionsListPage />);
    expect(screen.getByText('View and manage active sessions.')).toBeInTheDocument();
  });
});

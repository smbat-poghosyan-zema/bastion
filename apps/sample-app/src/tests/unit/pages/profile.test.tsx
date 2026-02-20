import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProfilePage } from '@/pages/profile';

const mockGet = vi.fn();

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: (...args: unknown[]) => mockGet(...args) },
  ApiError: class ApiError extends Error {
    code: string;
    statusCode: number;
    constructor(message: string, code: string, statusCode: number) {
      super(message);
      this.name = 'ApiError';
      this.code = code;
      this.statusCode = statusCode;
    }
  },
}));

describe('ProfilePage', () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should show loading state initially', () => {
    // Never resolve the promises
    mockGet.mockReturnValue(new Promise(() => {}));
    render(<ProfilePage />);
    expect(screen.getByText(/Loading profile/)).toBeInTheDocument();
  });

  it('should display user info on successful fetch', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/api/me') {
        return Promise.resolve({
          user: { sub: 'u-1', email: 'user@test.com', display_name: 'Test User', tenant_id: 't-1' },
        });
      }
      if (url === '/api/notes') {
        return Promise.resolve({ notes: [] });
      }
      return Promise.reject(new Error('Unknown endpoint'));
    });

    render(<ProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Profile')).toBeInTheDocument();
      expect(screen.getByText('u-1')).toBeInTheDocument();
      expect(screen.getByText('user@test.com')).toBeInTheDocument();
      expect(screen.getByText('Test User')).toBeInTheDocument();
      expect(screen.getByText('t-1')).toBeInTheDocument();
    });
  });

  it('should display notes when available', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/api/me') {
        return Promise.resolve({
          user: { sub: 'u-1', email: 'a@b.com', display_name: 'A', tenant_id: 't1' },
        });
      }
      if (url === '/api/notes') {
        return Promise.resolve({
          notes: [
            { id: 'n1', title: 'First Note', body: 'Note body 1', ownerId: 'u-1' },
            { id: 'n2', title: 'Second Note', body: 'Note body 2', ownerId: 'u-1' },
          ],
        });
      }
      return Promise.reject(new Error('Unknown'));
    });

    render(<ProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('First Note')).toBeInTheDocument();
      expect(screen.getByText('Note body 1')).toBeInTheDocument();
      expect(screen.getByText('Second Note')).toBeInTheDocument();
    });
  });

  it('should show no notes message when notes array is empty', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/api/me') {
        return Promise.resolve({
          user: { sub: 'u-1', email: 'a@b.com', display_name: 'A', tenant_id: 't1' },
        });
      }
      if (url === '/api/notes') {
        return Promise.resolve({ notes: [] });
      }
      return Promise.reject(new Error('Unknown'));
    });

    render(<ProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('No notes found.')).toBeInTheDocument();
    });
  });

  it('should show user error when /api/me fails', async () => {
    const { ApiError } = await import('@/lib/api-client');
    mockGet.mockImplementation((url: string) => {
      if (url === '/api/me') {
        return Promise.reject(new ApiError('Unauthorized', 'AUTH_ERROR', 401));
      }
      if (url === '/api/notes') {
        return Promise.resolve({ notes: [] });
      }
      return Promise.reject(new Error('Unknown'));
    });

    render(<ProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Unauthorized')).toBeInTheDocument();
    });
  });

  it('should show notes error when /api/notes fails', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/api/me') {
        return Promise.resolve({
          user: { sub: 'u-1', email: 'a@b.com', display_name: 'A', tenant_id: 't1' },
        });
      }
      if (url === '/api/notes') {
        return Promise.reject(new Error('Network Error'));
      }
      return Promise.reject(new Error('Unknown'));
    });

    render(<ProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Failed to load notes')).toBeInTheDocument();
    });
  });

  it('should show no user data message when user fetch returns null', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/api/me') {
        return Promise.reject(new Error('Server down'));
      }
      if (url === '/api/notes') {
        return Promise.resolve({ notes: [] });
      }
      return Promise.reject(new Error('Unknown'));
    });

    render(<ProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Failed to load user info')).toBeInTheDocument();
    });
  });
});

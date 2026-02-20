import { QueryClient } from '@tanstack/react-query';

/** Shared react-query client instance. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

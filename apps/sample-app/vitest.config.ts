import path from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/tests/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/tests/**',
        'src/vite-env.d.ts',
        'src/main.tsx',
        'src/globals.css',
      ],
      thresholds: {
        statements: 90,
        branches: 80,
        functions: 65,
        lines: 90,
      },
    },
  },
});

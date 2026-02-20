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
        'src/components/ui/**',
        'src/components/layout/**',
        'src/components/shared/theme-toggle.tsx',
        'src/components/shared/empty-state.tsx',
        'src/components/shared/error-boundary.tsx',
        // WHY: sign-up-form is dead code — replaced by RegisterTenantForm in the sign-up redesign
        'src/components/forms/sign-up-form.tsx',
        'src/vite-env.d.ts',
        'src/main.tsx',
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

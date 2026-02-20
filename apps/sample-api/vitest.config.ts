import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    coverage: {
      provider: 'v8',
      exclude: ['dist/**', 'vitest.config.ts', '**/*.d.ts'],
      thresholds: {
        statements: 95,
        branches: 93,
        functions: 95,
        lines: 95,
      },
    },
  },
});

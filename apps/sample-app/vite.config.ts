import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/sample-api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        rewrite: (reqPath) => reqPath.replace(/^\/sample-api/, ''),
      },
    },
  },
  build: {
    outDir: 'dist',
  },
});

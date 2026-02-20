import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app';
import './globals.css';
import { useAuthStore } from './stores/auth-store';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element not found');
}

// Initialize auth state (attempt token refresh if available)
void useAuthStore.getState().initialize();

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

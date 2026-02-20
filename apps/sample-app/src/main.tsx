import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { App } from './app';
import { useAuthStore } from './stores/auth-store';
import './globals.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('Root element not found');
}

void useAuthStore.getState().initialize();

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { resetAuthClient } from '@/lib/auth-client';
import { useAuthStore } from '@/stores/auth-store';
import { useConfigStore } from '@/stores/config-store';

/**
 * Setup page for configuring Bastion connection parameters.
 * Allows users to set Tenant ID, Client ID, and API Base URL.
 *
 * @returns The setup page component
 */
export function SetupPage(): React.JSX.Element {
  const { tenantId, clientId, apiBaseUrl, isConfigured, saveConfig, resetConfig } =
    useConfigStore();
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const navigate = useNavigate();

  const [formTenantId, setFormTenantId] = useState(tenantId);
  const [formClientId, setFormClientId] = useState(clientId);
  const [formApiBaseUrl, setFormApiBaseUrl] = useState(apiBaseUrl);
  const [error, setError] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent): void => {
    e.preventDefault();
    setError(null);

    const trimmedTenantId = formTenantId.trim();
    if (!trimmedTenantId) {
      setError('Tenant ID is required.');
      return;
    }

    saveConfig({
      tenantId: trimmedTenantId,
      clientId: formClientId.trim(),
      apiBaseUrl: formApiBaseUrl.trim(),
    });
    resetAuthClient();
    clearAuth();
    navigate('/sign-in');
  };

  const handleReset = (): void => {
    resetConfig();
    resetAuthClient();
    clearAuth();
    const state = useConfigStore.getState();
    setFormTenantId(state.tenantId);
    setFormClientId(state.clientId);
    setFormApiBaseUrl(state.apiBaseUrl);
    setError(null);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="w-full max-w-md rounded-lg bg-white p-8 shadow">
        <h1 className="mb-2 text-center text-2xl font-bold text-gray-900">
          Connect to Bastion
        </h1>
        <p className="mb-6 text-center text-sm text-gray-500">
          Configure your Bastion server connection.
        </p>

        {error && (
          <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="tenantId" className="block text-sm font-medium text-gray-700">
              Tenant ID <span className="text-red-500">*</span>
            </label>
            <input
              id="tenantId"
              type="text"
              required
              value={formTenantId}
              onChange={(e) => setFormTenantId(e.target.value)}
              className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="tenant-abc-123"
            />
          </div>

          <div>
            <label htmlFor="clientId" className="block text-sm font-medium text-gray-700">
              Client ID
            </label>
            <input
              id="clientId"
              type="text"
              value={formClientId}
              onChange={(e) => setFormClientId(e.target.value)}
              className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="client-id (optional)"
            />
          </div>

          <div>
            <label htmlFor="apiBaseUrl" className="block text-sm font-medium text-gray-700">
              API Base URL
            </label>
            <input
              id="apiBaseUrl"
              type="text"
              value={formApiBaseUrl}
              onChange={(e) => setFormApiBaseUrl(e.target.value)}
              className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="https://auth.example.com"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Save &amp; Connect
          </button>
        </form>

        {isConfigured && (
          <button
            type="button"
            onClick={handleReset}
            className="mt-3 w-full rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Reset Configuration
          </button>
        )}
      </div>
    </div>
  );
}

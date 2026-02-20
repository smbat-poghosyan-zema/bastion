import { useEffect, useState } from 'react';

import { useAuthStore } from '@/stores/auth-store';
import { useConfigStore } from '@/stores/config-store';

/**
 * Decode an entire JWT payload into a record of claims.
 *
 * @param token - JWT string
 * @returns Parsed claims or null on failure
 */
function decodeAllClaims(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    const payload = parts[1];
    if (!payload) return null;
    return JSON.parse(atob(payload)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Claims to highlight in the table, in display order. */
const HIGHLIGHT_CLAIMS = ['sub', 'email', 'tenant_id', 'iat', 'exp'] as const;

/**
 * Format a claim value for display.
 *
 * @param key - Claim name
 * @param value - Claim value
 * @returns Formatted string
 */
function formatClaim(key: string, value: unknown): string {
  if ((key === 'iat' || key === 'exp') && typeof value === 'number') {
    return new Date(value * 1000).toLocaleString();
  }
  if (typeof value === 'object' && value !== null) {
    return JSON.stringify(value);
  }
  return String(value);
}

/**
 * Dashboard page showing decoded JWT claims and a live expiry countdown.
 *
 * @returns The dashboard page component
 */
export function DashboardPage(): React.JSX.Element {
  const accessToken = useAuthStore((state) => state.accessToken);
  const tenantId = useConfigStore((state) => state.tenantId);
  const clientId = useConfigStore((state) => state.clientId);
  const apiBaseUrl = useConfigStore((state) => state.apiBaseUrl);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  const claims = accessToken ? decodeAllClaims(accessToken) : null;

  useEffect(() => {
    if (!claims || typeof claims['exp'] !== 'number') {
      setSecondsLeft(null);
      return;
    }

    const exp = claims['exp'] as number;

    const tick = (): void => {
      const remaining = Math.max(0, exp - Math.floor(Date.now() / 1000));
      setSecondsLeft(remaining);
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [claims]);

  if (!accessToken || !claims) {
    return (
      <p className="text-gray-500">No access token available.</p>
    );
  }

  const minutes = secondsLeft !== null ? Math.floor(secondsLeft / 60) : 0;
  const seconds = secondsLeft !== null ? secondsLeft % 60 : 0;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-gray-800">JWT Claims</h2>
        <div className="overflow-hidden rounded border border-gray-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-100 text-gray-600">
              <tr>
                <th className="px-4 py-2 font-medium">Claim</th>
                <th className="px-4 py-2 font-medium">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {HIGHLIGHT_CLAIMS.map((key) => {
                const value = claims[key];
                return (
                  <tr key={key}>
                    <td className="px-4 py-2 font-mono text-gray-700">{key}</td>
                    <td className="px-4 py-2 text-gray-900">
                      {value !== undefined ? formatClaim(key, value) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold text-gray-800">Token Expiry</h2>
        {secondsLeft !== null ? (
          <p
            className={`text-2xl font-mono ${secondsLeft <= 60 ? 'text-red-600' : 'text-gray-900'}`}
          >
            {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
          </p>
        ) : (
          <p className="text-gray-500">No expiry claim found.</p>
        )}
      </section>

      <section>
        <button
          type="button"
          onClick={() => setShowRaw((prev) => !prev)}
          className="text-sm font-medium text-blue-600 hover:text-blue-500"
        >
          {showRaw ? 'Hide' : 'Show'} Raw Token
        </button>
        {showRaw && (
          <pre className="mt-2 max-h-40 overflow-auto rounded bg-gray-800 p-4 text-xs text-green-400 break-all whitespace-pre-wrap">
            {accessToken}
          </pre>
        )}
      </section>

      <section data-testid="connection-info">
        <h2 className="mb-3 text-lg font-semibold text-gray-800">Connection Info</h2>
        <div className="overflow-hidden rounded border border-gray-200">
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-gray-200">
              <tr>
                <td className="px-4 py-2 font-medium text-gray-600">Tenant ID</td>
                <td className="px-4 py-2 font-mono text-gray-900">{tenantId || '—'}</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium text-gray-600">Client ID</td>
                <td className="px-4 py-2 font-mono text-gray-900">{clientId || '—'}</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium text-gray-600">API Base URL</td>
                <td className="px-4 py-2 font-mono text-gray-900">{apiBaseUrl || '(default)'}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

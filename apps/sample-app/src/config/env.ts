/** Tenant ID for the sample application. */
export const VITE_TENANT_ID = import.meta.env['VITE_TENANT_ID'] as string | undefined;

/** Base URL for the sample API backend. */
export const VITE_SAMPLE_API_URL = (import.meta.env['VITE_SAMPLE_API_URL'] as string | undefined) ?? '/sample-api';

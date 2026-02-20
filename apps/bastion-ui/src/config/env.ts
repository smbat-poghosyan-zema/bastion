/** Typed environment configuration for the Bastion UI. */
export const env = {
  /** Base URL for API requests. Defaults to empty string so Vite proxy handles /api. */
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL as string | undefined ?? '',
  /** Tenant ID for multi-tenant requests. */
  tenantId: import.meta.env.VITE_TENANT_ID as string | undefined ?? '',
} as const;

-- 0004_add_federated_identities.sql
-- Creates the federated_identities table for social sign-in (Google, etc.)
-- and enables RLS for tenant isolation.

-- Enum for social providers
CREATE TYPE social_provider AS ENUM ('google');

-- Federated Identities
CREATE TABLE federated_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider social_provider NOT NULL,
  provider_subject_id VARCHAR(255) NOT NULL,
  provider_email VARCHAR(255),
  provider_display_name VARCHAR(255),
  provider_avatar_url VARCHAR(2048),
  metadata JSONB NOT NULL DEFAULT '{}',
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Unique constraint: one identity per provider per subject per tenant
CREATE UNIQUE INDEX federated_identities_tenant_provider_subject_idx
  ON federated_identities (tenant_id, provider, provider_subject_id);

-- Index for looking up by user
CREATE INDEX federated_identities_user_id_idx
  ON federated_identities (user_id);

-- Index for looking up by provider email within a tenant
CREATE INDEX federated_identities_tenant_email_idx
  ON federated_identities (tenant_id, provider_email);

-- RLS
ALTER TABLE federated_identities ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_select ON federated_identities
  FOR SELECT USING (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation_modify ON federated_identities
  FOR ALL USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

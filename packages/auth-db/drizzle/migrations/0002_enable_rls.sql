-- 0002_enable_rls.sql
-- Enables Row Level Security on all tenant-scoped tables.
-- Policies use the GUC variable app.tenant_id set by setTenantContext().

-- Helper: tenant isolation policy macro
-- Each table with a tenant_id column gets RLS enabled and two policies:
--   1. tenant_isolation_select — users can only SELECT rows matching their tenant
--   2. tenant_isolation_modify — users can only INSERT/UPDATE/DELETE rows matching their tenant

-- Users
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_select ON users
  FOR SELECT USING (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation_modify ON users
  FOR ALL USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

-- Sessions
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_select ON sessions
  FOR SELECT USING (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation_modify ON sessions
  FOR ALL USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

-- Refresh Tokens
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_select ON refresh_tokens
  FOR SELECT USING (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation_modify ON refresh_tokens
  FOR ALL USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

-- Client Applications
ALTER TABLE client_apps ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_select ON client_apps
  FOR SELECT USING (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation_modify ON client_apps
  FOR ALL USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

-- Roles
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_select ON roles
  FOR SELECT USING (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation_modify ON roles
  FOR ALL USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

-- Audit Logs
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_select ON audit_logs
  FOR SELECT USING (tenant_id::text = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation_modify ON audit_logs
  FOR ALL USING (tenant_id::text = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));

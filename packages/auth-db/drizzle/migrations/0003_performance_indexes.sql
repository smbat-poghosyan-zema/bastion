-- 0003_performance_indexes.sql
-- Adds performance indexes for common query patterns.

-- Users: lookup by email within a tenant
CREATE INDEX idx_users_tenant_email ON users (tenant_id, email);

-- Users: filter by status within a tenant
CREATE INDEX idx_users_tenant_status ON users (tenant_id, status);

-- Sessions: lookup active sessions by user
CREATE INDEX idx_sessions_user_id ON sessions (user_id);

-- Sessions: expire stale sessions
CREATE INDEX idx_sessions_expires_at ON sessions (expires_at);

-- Sessions: tenant scoping
CREATE INDEX idx_sessions_tenant_id ON sessions (tenant_id);

-- Refresh Tokens: lookup by hash (token exchange)
CREATE INDEX idx_refresh_tokens_token_hash ON refresh_tokens (token_hash);

-- Refresh Tokens: family-based revocation
CREATE INDEX idx_refresh_tokens_family_id ON refresh_tokens (family_id);

-- Refresh Tokens: user-based revocation
CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens (user_id);

-- Refresh Tokens: expiration cleanup
CREATE INDEX idx_refresh_tokens_expires_at ON refresh_tokens (expires_at);

-- Auth Codes: expiration cleanup
CREATE INDEX idx_auth_codes_expires_at ON auth_codes (expires_at);

-- Auth Codes: lookup by client + user
CREATE INDEX idx_auth_codes_client_user ON auth_codes (client_id, user_id);

-- Client Apps: lookup by tenant
CREATE INDEX idx_client_apps_tenant_id ON client_apps (tenant_id);

-- Credentials: lookup by user + type
CREATE INDEX idx_credentials_user_type ON credentials (user_id, type);

-- Roles: lookup by tenant
CREATE INDEX idx_roles_tenant_id ON roles (tenant_id);

-- Audit Logs: query by tenant + time (newest first)
CREATE INDEX idx_audit_logs_tenant_timestamp ON audit_logs (tenant_id, timestamp DESC);

-- Audit Logs: query by user within a tenant
CREATE INDEX idx_audit_logs_tenant_user ON audit_logs (tenant_id, user_id);

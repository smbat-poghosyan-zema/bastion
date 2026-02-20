import { getTableName } from 'drizzle-orm';
import { describe, it, expect } from 'vitest';

import { auditLogs } from '../../src/schema/audit-logs.js';
import { authCodes } from '../../src/schema/auth-codes.js';
import { clientApps } from '../../src/schema/client-apps.js';
import { credentials } from '../../src/schema/credentials.js';
import { federatedIdentities } from '../../src/schema/federated-identities.js';
import { permissions } from '../../src/schema/permissions.js';
import { refreshTokens } from '../../src/schema/refresh-tokens.js';
import { rolePermissions } from '../../src/schema/role-permissions.js';
import { roles } from '../../src/schema/roles.js';
import { sessions } from '../../src/schema/sessions.js';
import { tenants } from '../../src/schema/tenants.js';
import { userRoles } from '../../src/schema/user-roles.js';
import { users } from '../../src/schema/users.js';

describe('Schema table names', () => {
  it('should use snake_case plural table names', () => {
    expect(getTableName(tenants)).toBe('tenants');
    expect(getTableName(users)).toBe('users');
    expect(getTableName(credentials)).toBe('credentials');
    expect(getTableName(sessions)).toBe('sessions');
    expect(getTableName(refreshTokens)).toBe('refresh_tokens');
    expect(getTableName(authCodes)).toBe('auth_codes');
    expect(getTableName(clientApps)).toBe('client_apps');
    expect(getTableName(roles)).toBe('roles');
    expect(getTableName(permissions)).toBe('permissions');
    expect(getTableName(rolePermissions)).toBe('role_permissions');
    expect(getTableName(userRoles)).toBe('user_roles');
    expect(getTableName(auditLogs)).toBe('audit_logs');
    expect(getTableName(federatedIdentities)).toBe('federated_identities');
  });
});

describe('Tenants schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(tenants);
    expect(cols).toContain('id');
    expect(cols).toContain('name');
    expect(cols).toContain('slug');
    expect(cols).toContain('plan');
    expect(cols).toContain('settings');
    expect(cols).toContain('createdAt');
    expect(cols).toContain('updatedAt');
  });
});

describe('Users schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(users);
    expect(cols).toContain('id');
    expect(cols).toContain('email');
    expect(cols).toContain('emailVerified');
    expect(cols).toContain('displayName');
    expect(cols).toContain('avatarUrl');
    expect(cols).toContain('status');
    expect(cols).toContain('tenantId');
    expect(cols).toContain('metadata');
    expect(cols).toContain('createdAt');
    expect(cols).toContain('updatedAt');
  });
});

describe('Credentials schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(credentials);
    expect(cols).toContain('id');
    expect(cols).toContain('userId');
    expect(cols).toContain('type');
    expect(cols).toContain('data');
    expect(cols).toContain('createdAt');
    expect(cols).toContain('lastUsedAt');
  });
});

describe('Sessions schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(sessions);
    expect(cols).toContain('id');
    expect(cols).toContain('userId');
    expect(cols).toContain('tenantId');
    expect(cols).toContain('ipAddress');
    expect(cols).toContain('userAgent');
    expect(cols).toContain('expiresAt');
    expect(cols).toContain('createdAt');
    expect(cols).toContain('lastActiveAt');
  });
});

describe('Refresh tokens schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(refreshTokens);
    expect(cols).toContain('id');
    expect(cols).toContain('userId');
    expect(cols).toContain('tenantId');
    expect(cols).toContain('clientId');
    expect(cols).toContain('familyId');
    expect(cols).toContain('tokenHash');
    expect(cols).toContain('expiresAt');
    expect(cols).toContain('rotatedAt');
    expect(cols).toContain('revokedAt');
    expect(cols).toContain('revokeReason');
    expect(cols).toContain('createdAt');
  });
});

describe('Auth codes schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(authCodes);
    expect(cols).toContain('id');
    expect(cols).toContain('clientId');
    expect(cols).toContain('userId');
    expect(cols).toContain('redirectUri');
    expect(cols).toContain('scopes');
    expect(cols).toContain('codeChallenge');
    expect(cols).toContain('codeChallengeMethod');
    expect(cols).toContain('expiresAt');
    expect(cols).toContain('consumedAt');
    expect(cols).toContain('createdAt');
  });
});

describe('Client apps schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(clientApps);
    expect(cols).toContain('id');
    expect(cols).toContain('clientSecret');
    expect(cols).toContain('name');
    expect(cols).toContain('type');
    expect(cols).toContain('redirectUris');
    expect(cols).toContain('allowedScopes');
    expect(cols).toContain('tenantId');
    expect(cols).toContain('settings');
    expect(cols).toContain('createdAt');
    expect(cols).toContain('updatedAt');
  });
});

describe('Roles schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(roles);
    expect(cols).toContain('id');
    expect(cols).toContain('tenantId');
    expect(cols).toContain('name');
    expect(cols).toContain('description');
    expect(cols).toContain('isSystem');
    expect(cols).toContain('createdAt');
  });
});

describe('Permissions schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(permissions);
    expect(cols).toContain('id');
    expect(cols).toContain('name');
    expect(cols).toContain('description');
    expect(cols).toContain('resource');
    expect(cols).toContain('action');
  });
});

describe('Role-permissions schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(rolePermissions);
    expect(cols).toContain('roleId');
    expect(cols).toContain('permissionId');
  });
});

describe('User-roles schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(userRoles);
    expect(cols).toContain('userId');
    expect(cols).toContain('roleId');
  });
});

describe('Audit logs schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(auditLogs);
    expect(cols).toContain('id');
    expect(cols).toContain('tenantId');
    expect(cols).toContain('userId');
    expect(cols).toContain('action');
    expect(cols).toContain('resource');
    expect(cols).toContain('resourceId');
    expect(cols).toContain('outcome');
    expect(cols).toContain('metadata');
    expect(cols).toContain('ipAddress');
    expect(cols).toContain('userAgent');
    expect(cols).toContain('timestamp');
  });
});

describe('Federated identities schema', () => {
  it('should define expected columns', () => {
    const cols = Object.keys(federatedIdentities);
    expect(cols).toContain('id');
    expect(cols).toContain('userId');
    expect(cols).toContain('tenantId');
    expect(cols).toContain('provider');
    expect(cols).toContain('providerSubjectId');
    expect(cols).toContain('providerEmail');
    expect(cols).toContain('providerDisplayName');
    expect(cols).toContain('providerAvatarUrl');
    expect(cols).toContain('metadata');
    expect(cols).toContain('lastUsedAt');
    expect(cols).toContain('createdAt');
    expect(cols).toContain('updatedAt');
  });
});

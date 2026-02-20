import { auditLogs } from '../schema/audit-logs.js';
import { clientApps } from '../schema/client-apps.js';
import { credentials } from '../schema/credentials.js';
import { permissions } from '../schema/permissions.js';
import { rolePermissions } from '../schema/role-permissions.js';
import { roles } from '../schema/roles.js';
import { sessions } from '../schema/sessions.js';
import { tenants } from '../schema/tenants.js';
import { userRoles } from '../schema/user-roles.js';
import { users } from '../schema/users.js';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** Well-known UUIDs for seed data. */
export const SEED_IDS = {
  tenant: '00000000-0000-4000-a000-000000000001',
  adminUser: '00000000-0000-4000-a000-000000000002',
  regularUser: '00000000-0000-4000-a000-000000000003',
  webClient: '00000000-0000-4000-a000-000000000004',
  adminRole: '00000000-0000-4000-a000-000000000005',
  userRole: '00000000-0000-4000-a000-000000000006',
  readPermission: '00000000-0000-4000-a000-000000000007',
  writePermission: '00000000-0000-4000-a000-000000000008',
  managePermission: '00000000-0000-4000-a000-000000000009',
  session: '00000000-0000-4000-a000-00000000000a',
} as const;

/**
 * Seed the database with development/test data.
 * @param db - Drizzle database instance.
 */
export async function devSeed(db: NodePgDatabase): Promise<void> {
  // Tenant
  await db.insert(tenants).values({
    id: SEED_IDS.tenant,
    name: 'Acme Corp',
    slug: 'acme-corp',
    plan: 'pro',
    settings: { features: { mfa: true, sso: false } },
  });

  // Users
  await db.insert(users).values([
    {
      id: SEED_IDS.adminUser,
      email: 'admin@acme.test',
      emailVerified: true,
      displayName: 'Admin User',
      status: 'active',
      tenantId: SEED_IDS.tenant,
      metadata: { onboarded: true },
    },
    {
      id: SEED_IDS.regularUser,
      email: 'user@acme.test',
      emailVerified: false,
      displayName: 'Regular User',
      status: 'active',
      tenantId: SEED_IDS.tenant,
      metadata: {},
    },
  ]);

  // Credentials — password: AdminPass123!
  await db.insert(credentials).values([
    {
      userId: SEED_IDS.adminUser,
      type: 'password',
      data: {
        hash: '$argon2id$v=19$m=65536,t=3,p=4$aAoryJfwbaJwhAEgHC1RQA$MgWmEH0gOzuah7Uj4o6uBtqQcAlva/nn1E/Ku9UgnHM',
      },
    },
    {
      userId: SEED_IDS.regularUser,
      type: 'password',
      data: {
        hash: '$argon2id$v=19$m=65536,t=3,p=4$aAoryJfwbaJwhAEgHC1RQA$MgWmEH0gOzuah7Uj4o6uBtqQcAlva/nn1E/Ku9UgnHM',
      },
    },
  ]);

  // Client Application
  await db.insert(clientApps).values({
    id: SEED_IDS.webClient,
    name: 'Acme Web App',
    type: 'web',
    redirectUris: ['http://localhost:3000/callback'],
    allowedScopes: ['openid', 'profile', 'email'],
    tenantId: SEED_IDS.tenant,
    settings: {
      refreshTokenEnabled: true,
      refreshTokenTTL: 604_800,
      accessTokenTTL: 900,
      dpopRequired: false,
      mfaRequired: false,
      allowedGrantTypes: ['authorization_code', 'refresh_token'],
    },
  });

  // Permissions
  await db.insert(permissions).values([
    {
      id: SEED_IDS.readPermission,
      name: 'users:read',
      description: 'Read user profiles',
      resource: 'users',
      action: 'read',
    },
    {
      id: SEED_IDS.writePermission,
      name: 'users:write',
      description: 'Create and update users',
      resource: 'users',
      action: 'write',
    },
    {
      id: SEED_IDS.managePermission,
      name: 'users:manage',
      description: 'Full user management',
      resource: 'users',
      action: 'manage',
    },
  ]);

  // Roles
  await db.insert(roles).values([
    {
      id: SEED_IDS.adminRole,
      tenantId: SEED_IDS.tenant,
      name: 'admin',
      description: 'Full platform administrator',
      isSystem: true,
    },
    {
      id: SEED_IDS.userRole,
      tenantId: SEED_IDS.tenant,
      name: 'user',
      description: 'Regular user',
      isSystem: true,
    },
  ]);

  // Role → Permission mappings
  await db.insert(rolePermissions).values([
    { roleId: SEED_IDS.adminRole, permissionId: SEED_IDS.readPermission },
    { roleId: SEED_IDS.adminRole, permissionId: SEED_IDS.writePermission },
    { roleId: SEED_IDS.adminRole, permissionId: SEED_IDS.managePermission },
    { roleId: SEED_IDS.userRole, permissionId: SEED_IDS.readPermission },
  ]);

  // User → Role mappings
  await db.insert(userRoles).values([
    { userId: SEED_IDS.adminUser, roleId: SEED_IDS.adminRole },
    { userId: SEED_IDS.regularUser, roleId: SEED_IDS.userRole },
  ]);

  // Session
  const oneDay = 24 * 60 * 60 * 1000;
  await db.insert(sessions).values({
    id: SEED_IDS.session,
    userId: SEED_IDS.adminUser,
    tenantId: SEED_IDS.tenant,
    ipAddress: '127.0.0.1',
    userAgent: 'Mozilla/5.0 (seed)',
    expiresAt: new Date(Date.now() + oneDay),
  });

  // Audit log entry
  await db.insert(auditLogs).values({
    tenantId: SEED_IDS.tenant,
    userId: SEED_IDS.adminUser,
    action: 'user.signed_in',
    resource: 'session',
    resourceId: SEED_IDS.session,
    outcome: 'success',
    metadata: {},
    ipAddress: '127.0.0.1',
    userAgent: 'Mozilla/5.0 (seed)',
  });
}

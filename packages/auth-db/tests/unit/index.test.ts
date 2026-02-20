import { describe, it, expect } from 'vitest';

import {
  tenants,
  users,
  sessions,
  refreshTokens,
  authCodes,
  clientApps,
  credentials,
  roles,
  permissions,
  rolePermissions,
  userRoles,
  auditLogs,
  tenantPlanEnum,
  userStatusEnum,
  credentialTypeEnum,
  revokeReasonEnum,
  codeChallengeMethodEnum,
  clientAppTypeEnum,
  permissionActionEnum,
  auditOutcomeEnum,
  timestamps,
  tenantRef,
  SEED_IDS,
} from '../../src/index.js';

describe('auth-db barrel exports', () => {
  it('should export all table schemas', () => {
    expect(tenants).toBeDefined();
    expect(users).toBeDefined();
    expect(sessions).toBeDefined();
    expect(refreshTokens).toBeDefined();
    expect(authCodes).toBeDefined();
    expect(clientApps).toBeDefined();
    expect(credentials).toBeDefined();
    expect(roles).toBeDefined();
    expect(permissions).toBeDefined();
    expect(rolePermissions).toBeDefined();
    expect(userRoles).toBeDefined();
    expect(auditLogs).toBeDefined();
  });

  it('should export all enums', () => {
    expect(tenantPlanEnum).toBeDefined();
    expect(userStatusEnum).toBeDefined();
    expect(credentialTypeEnum).toBeDefined();
    expect(revokeReasonEnum).toBeDefined();
    expect(codeChallengeMethodEnum).toBeDefined();
    expect(clientAppTypeEnum).toBeDefined();
    expect(permissionActionEnum).toBeDefined();
    expect(auditOutcomeEnum).toBeDefined();
  });

  it('should export shared helpers', () => {
    expect(timestamps).toBeTypeOf('function');
    expect(tenantRef).toBeTypeOf('function');
  });

  it('should export SEED_IDS with all expected keys', () => {
    expect(SEED_IDS).toBeDefined();
    expect(SEED_IDS.tenant).toBe('00000000-0000-4000-a000-000000000001');
    expect(SEED_IDS.adminUser).toBe('00000000-0000-4000-a000-000000000002');
    expect(SEED_IDS.regularUser).toBe('00000000-0000-4000-a000-000000000003');
    expect(SEED_IDS.webClient).toBe('00000000-0000-4000-a000-000000000004');
    expect(SEED_IDS.adminRole).toBe('00000000-0000-4000-a000-000000000005');
    expect(SEED_IDS.userRole).toBe('00000000-0000-4000-a000-000000000006');
    expect(SEED_IDS.readPermission).toBe('00000000-0000-4000-a000-000000000007');
    expect(SEED_IDS.writePermission).toBe('00000000-0000-4000-a000-000000000008');
    expect(SEED_IDS.managePermission).toBe('00000000-0000-4000-a000-000000000009');
    expect(SEED_IDS.session).toBe('00000000-0000-4000-a000-00000000000a');
  });
});

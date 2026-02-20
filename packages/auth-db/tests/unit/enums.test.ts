import { describe, it, expect } from 'vitest';

import {
  tenantPlanEnum,
  userStatusEnum,
  credentialTypeEnum,
  revokeReasonEnum,
  codeChallengeMethodEnum,
  clientAppTypeEnum,
  permissionActionEnum,
  auditOutcomeEnum,
  socialProviderEnum,
} from '../../src/schema/index.js';

describe('PostgreSQL Enums', () => {
  it('should define tenant plan values', () => {
    expect(tenantPlanEnum.enumValues).toEqual(['free', 'starter', 'pro', 'enterprise']);
  });

  it('should define user status values', () => {
    expect(userStatusEnum.enumValues).toEqual(['active', 'inactive', 'suspended', 'deleted']);
  });

  it('should define credential type values', () => {
    expect(credentialTypeEnum.enumValues).toEqual(['password', 'webauthn', 'totp', 'backup_codes']);
  });

  it('should define revoke reason values', () => {
    expect(revokeReasonEnum.enumValues).toEqual([
      'rotation',
      'logout',
      'reuse_detected',
      'admin',
      'expired',
    ]);
  });

  it('should define code challenge method values', () => {
    expect(codeChallengeMethodEnum.enumValues).toEqual(['S256', 'plain']);
  });

  it('should define client app type values', () => {
    expect(clientAppTypeEnum.enumValues).toEqual(['web', 'spa', 'mobile', 'service']);
  });

  it('should define permission action values', () => {
    expect(permissionActionEnum.enumValues).toEqual(['read', 'write', 'delete', 'manage']);
  });

  it('should define audit outcome values', () => {
    expect(auditOutcomeEnum.enumValues).toEqual(['success', 'failure']);
  });

  it('should define social provider values', () => {
    expect(socialProviderEnum.enumValues).toEqual(['google']);
  });
});

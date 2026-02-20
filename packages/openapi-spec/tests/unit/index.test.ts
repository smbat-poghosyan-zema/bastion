import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { OPENAPI_SPEC_VERSION } from '../../src/index.js';

type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'options' | 'head' | 'trace';

type Operation = {
  path: string;
  method: HttpMethod;
  block: string;
};

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKSPACE_ROOT = resolve(PACKAGE_ROOT, '..', '..', '..');
const SPEC_PATH = resolve(PACKAGE_ROOT, 'spec.yaml');

function getPathsSection(specContent: string): string {
  const sectionMatch = /^paths:\n([\s\S]*?)^components:\n/m.exec(specContent);

  if (!sectionMatch || !sectionMatch[1]) {
    throw new Error('paths section could not be found in spec.yaml');
  }

  return sectionMatch[1];
}

function extractOperations(specContent: string): Operation[] {
  let currentPath = '';
  let currentMethod: HttpMethod | null = null;
  let currentBlockLines: string[] = [];
  const operations: Operation[] = [];
  const pathsSectionLines = getPathsSection(specContent).split('\n');

  const flushOperation = () => {
    if (!currentPath || !currentMethod) {
      return;
    }

    operations.push({
      path: currentPath,
      method: currentMethod,
      block: `${currentBlockLines.join('\n')}\n`,
    });
    currentMethod = null;
    currentBlockLines = [];
  };

  for (const line of pathsSectionLines) {
    const pathMatch = /^  (\/[^:]+):$/.exec(line);
    const methodMatch = /^    (get|post|put|patch|delete|options|head|trace):$/.exec(line);

    if (pathMatch && pathMatch[1]) {
      flushOperation();
      currentPath = pathMatch[1];
      continue;
    }

    if (methodMatch && methodMatch[1]) {
      flushOperation();
      if (!isHttpMethod(methodMatch[1])) {
        throw new Error(`unsupported HTTP method: ${methodMatch[1]}`);
      }
      currentMethod = methodMatch[1];
      continue;
    }

    if (currentMethod) {
      currentBlockLines.push(line);
    }
  }

  flushOperation();
  return operations;
}

function isHttpMethod(value: string): value is HttpMethod {
  return (
    value === 'get' ||
    value === 'post' ||
    value === 'put' ||
    value === 'patch' ||
    value === 'delete' ||
    value === 'options' ||
    value === 'head' ||
    value === 'trace'
  );
}

function extractOperationId(operation: Operation): string {
  const match = /\n      operationId: ([^\n]+)/.exec(operation.block);

  if (!match || !match[1]) {
    throw new Error(`operationId missing for ${operation.method.toUpperCase()} ${operation.path}`);
  }

  return match[1].trim();
}

describe('openapi-spec', () => {
  it('should expose version constant when package is imported', () => {
    expect(OPENAPI_SPEC_VERSION).toBe('0.0.0');
  });

  it('should pass redocly validation when linting spec', () => {
    execFileSync('pnpm', ['--filter', '@bastion/openapi-spec', 'validate'], {
      cwd: WORKSPACE_ROOT,
      stdio: 'pipe',
    });
  });

  it('should define all required endpoint groups when checking path inventory', () => {
    const specContent = readFileSync(SPEC_PATH, 'utf8');
    const operations = extractOperations(specContent);
    const paths = new Set<string>(operations.map((operation) => operation.path));

    const expectedPaths = [
      '/auth/authorize',
      '/auth/token',
      '/auth/revoke',
      '/auth/userinfo',
      '/auth/logout',
      '/auth/.well-known/openid-configuration',
      '/auth/.well-known/jwks.json',
      '/auth/sign-in',
      '/auth/sign-up',
      '/auth/forgot-password',
      '/auth/reset-password',
      '/auth/verify-email',
      '/mfa/totp/enroll',
      '/mfa/totp/verify',
      '/mfa/webauthn/register/options',
      '/mfa/webauthn/register/verify',
      '/mfa/webauthn/authenticate/options',
      '/mfa/webauthn/authenticate/verify',
      '/mfa/backup-codes/regenerate',
      '/sessions',
      '/sessions/{sessionId}',
      '/admin/users',
      '/admin/users/{userId}',
      '/admin/users/{userId}/roles',
      '/admin/users/{userId}/roles/{roleId}',
      '/admin/tenants',
      '/admin/tenants/{tenantId}',
      '/admin/clients',
      '/admin/clients/{clientId}',
      '/admin/roles',
      '/admin/roles/{roleId}',
      '/admin/permissions',
      '/admin/permissions/{permissionId}',
      '/health',
      '/health/ready',
    ];

    for (const path of expectedPaths) {
      expect(paths.has(path)).toBe(true);
    }
  });

  it('should define operationId and responses for each operation when parsing paths', () => {
    const specContent = readFileSync(SPEC_PATH, 'utf8');
    const operations = extractOperations(specContent);
    const operationIds = operations.map((operation) => extractOperationId(operation));

    expect(operations.length).toBeGreaterThan(0);
    expect(new Set(operationIds).size).toBe(operationIds.length);

    for (const operation of operations) {
      expect(operation.block).toMatch(/\n      responses:\n/);
      expect(operation.block).toMatch(/\n        '(?:2|4|5)\d{2}':/);
    }
  });

  it('should define required schemas and security schemes when reading components', () => {
    const specContent = readFileSync(SPEC_PATH, 'utf8');

    const requiredSchemas = [
      'AuthorizeRequest',
      'TokenRequest',
      'TokenResponse',
      'SignInRequest',
      'SignUpRequest',
      'ErrorResponse',
      'User',
      'Tenant',
      'Session',
      'ClientApp',
      'Role',
      'Permission',
      'HealthResponse',
      'ReadyResponse',
    ];

    const requiredSecuritySchemes = ['bearerAuth', 'dpopAuth', 'cookieAuth', 'adminAuth'];

    for (const schemaName of requiredSchemas) {
      const schemaPattern = new RegExp(`^    ${schemaName}:$`, 'm');
      expect(specContent).toMatch(schemaPattern);
    }

    for (const securitySchemeName of requiredSecuritySchemes) {
      const securitySchemePattern = new RegExp(`^    ${securitySchemeName}:$`, 'm');
      expect(specContent).toMatch(securitySchemePattern);
    }
  });
});

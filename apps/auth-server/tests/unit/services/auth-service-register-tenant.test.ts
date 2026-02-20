import { describe, it, expect, beforeEach, vi } from 'vitest';

import {
  createAuthService,
  slugify,
  generateUniqueSlug,
} from '../../../src/services/auth-service.js';

import type { AuthService } from '../../../src/services/auth-service.js';

vi.mock('@bastion/auth-db', () => ({
  findUserByEmail: vi.fn(),
  findUserById: vi.fn(),
  insertUser: vi.fn(),
  updateUser: vi.fn(),
  findCredentialsByUserAndType: vi.fn(),
  insertCredential: vi.fn(),
  updateCredential: vi.fn(),
  insertRefreshToken: vi.fn(),
  findRefreshTokenByHash: vi.fn(),
  revokeRefreshToken: vi.fn(),
  revokeTokenFamily: vi.fn(),
  revokeAllTokensByUser: vi.fn(),
  insertAuditLog: vi.fn(),
  countUsersByTenant: vi.fn(),
  insertTenant: vi.fn(),
  findTenantBySlug: vi.fn(),
}));

const authDb = await import('@bastion/auth-db');
const findUserByEmail = vi.mocked(authDb.findUserByEmail);
const insertUser = vi.mocked(authDb.insertUser);
const insertCredential = vi.mocked(authDb.insertCredential);
const insertRefreshToken = vi.mocked(authDb.insertRefreshToken);
const insertAuditLog = vi.mocked(authDb.insertAuditLog);
const countUsersByTenant = vi.mocked(authDb.countUsersByTenant);
const insertTenant = vi.mocked(authDb.insertTenant);
const findTenantBySlug = vi.mocked(authDb.findTenantBySlug);

const TENANT_ID = 'tenant-new-123';
const USER_ID = 'user-new-456';

function createMockDeps() {
  return {
    db: {} as never,
    passwordService: {
      hashPassword: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: 'hashed-password' }),
      verifyPassword: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: true }),
      needsRehash: vi.fn().mockReturnValue(false),
      validatePolicy: vi.fn().mockReturnValue({ _tag: 'Ok' as const, value: [] }),
      checkBreach: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: false }),
    },
    tokenService: {
      createAccessToken: vi
        .fn()
        .mockResolvedValue({ _tag: 'Ok' as const, value: 'access-token-jwt' }),
      verifyAccessToken: vi.fn(),
      createIdToken: vi.fn(),
      verifyIdToken: vi.fn(),
      generateRefreshToken: vi.fn().mockReturnValue({
        _tag: 'Ok' as const,
        value: { token: 'raw-refresh-token', hash: 'hashed-refresh-token' },
      }),
      hashRefreshToken: vi.fn().mockReturnValue('hashed-refresh-token'),
      createRefreshTokenFamily: vi.fn(),
      validateRefreshTokenReuse: vi.fn(),
      createDPoPProof: vi.fn(),
      verifyDPoPProof: vi.fn(),
      getJWKS: vi.fn(),
    },
    sessionStore: {
      create: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: { id: 'session-1' } }),
      get: vi.fn(),
      touch: vi.fn(),
      destroy: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: true }),
      destroyAllForUser: vi.fn().mockResolvedValue({ _tag: 'Ok' as const, value: 1 }),
      listForUser: vi.fn(),
    },
    accessTokenTtlSeconds: 900,
    refreshTokenTtlSeconds: 604800,
  };
}

function mockTenant(overrides: Record<string, unknown> = {}) {
  return {
    id: TENANT_ID,
    name: 'Acme Corp',
    slug: 'acme-corp',
    plan: 'free' as const,
    settings: { features: {} },
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function mockUser(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    email: 'admin@acme.com',
    emailVerified: false,
    displayName: 'Admin User',
    avatarUrl: null,
    status: 'active' as const,
    tenantId: TENANT_ID,
    metadata: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function mockRefreshTokenRow() {
  return {
    id: 'rt-1',
    userId: USER_ID,
    tenantId: TENANT_ID,
    clientId: TENANT_ID,
    familyId: 'family-1',
    tokenHash: 'hashed-refresh-token',
    expiresAt: new Date(Date.now() + 86400000),
    rotatedAt: null,
    revokedAt: null,
    revokeReason: null,
    createdAt: new Date(),
  };
}

describe('slugify', () => {
  it('should convert to lowercase kebab-case', () => {
    expect(slugify('Acme Corp')).toBe('acme-corp');
  });

  it('should replace non-alphanumeric characters with hyphens', () => {
    expect(slugify('My Org & Partners!')).toBe('my-org-partners');
  });

  it('should collapse multiple hyphens', () => {
    expect(slugify('foo---bar')).toBe('foo-bar');
  });

  it('should trim leading and trailing hyphens', () => {
    expect(slugify('--hello--')).toBe('hello');
  });

  it('should truncate to 63 characters', () => {
    const longName = 'a'.repeat(100);
    expect(slugify(longName).length).toBeLessThanOrEqual(63);
  });

  it('should handle already valid slugs', () => {
    expect(slugify('my-org')).toBe('my-org');
  });

  it('should handle unicode characters', () => {
    expect(slugify('Über Café')).toBe('ber-caf');
  });
});

describe('generateUniqueSlug', () => {
  it('should return base slug when not taken', async () => {
    const findBySlug = vi.fn().mockResolvedValue(undefined);
    const result = await generateUniqueSlug('Acme Corp', findBySlug);
    expect(result).toBe('acme-corp');
    expect(findBySlug).toHaveBeenCalledTimes(1);
  });

  it('should append counter when base slug is taken', async () => {
    const findBySlug = vi.fn()
      .mockResolvedValueOnce({ id: 'existing' }) // acme-corp is taken
      .mockResolvedValueOnce(undefined);          // acme-corp-2 is free
    const result = await generateUniqueSlug('Acme Corp', findBySlug);
    expect(result).toBe('acme-corp-2');
  });

  it('should increment counter when multiple slugs are taken', async () => {
    const findBySlug = vi.fn()
      .mockResolvedValueOnce({ id: 'existing' }) // acme-corp is taken
      .mockResolvedValueOnce({ id: 'existing' }) // acme-corp-2 is taken
      .mockResolvedValueOnce({ id: 'existing' }) // acme-corp-3 is taken
      .mockResolvedValueOnce(undefined);          // acme-corp-4 is free
    const result = await generateUniqueSlug('Acme Corp', findBySlug);
    expect(result).toBe('acme-corp-4');
  });

  it('should append random suffix when all sequential attempts are exhausted', async () => {
    // All 10 sequential attempts fail
    const findBySlug = vi.fn().mockResolvedValue({ id: 'existing' });
    const result = await generateUniqueSlug('Acme Corp', findBySlug);
    expect(result).toMatch(/^acme-corp-[a-f0-9]{4}$/);
  });
});

describe('AuthService.registerTenant', () => {
  let deps: ReturnType<typeof createMockDeps>;
  let authService: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();

    deps = createMockDeps();
    authService = createAuthService(deps);

    findTenantBySlug.mockResolvedValue(undefined);
    insertTenant.mockResolvedValue(mockTenant());
    findUserByEmail.mockResolvedValue(undefined);
    insertUser.mockResolvedValue(mockUser());
    insertCredential.mockResolvedValue({} as never);
    insertRefreshToken.mockResolvedValue(mockRefreshTokenRow());
    insertAuditLog.mockResolvedValue({} as never);
    countUsersByTenant.mockResolvedValue(0);
  });

  it('should create tenant with correct fields', async () => {
    const result = await authService.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(insertTenant).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        name: 'Acme Corp',
        slug: 'acme-corp',
        plan: 'free',
      }),
    );
    expect(result.tenant['name']).toBe('Acme Corp');
    expect(result.tenant['slug']).toBe('acme-corp');
  });

  it('should create user in the new tenant', async () => {
    await authService.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(insertUser).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        email: 'admin@acme.com',
        displayName: 'Admin User',
        tenantId: TENANT_ID,
        emailVerified: false,
      }),
    );
  });

  it('should hash password via passwordService', async () => {
    await authService.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(deps.passwordService.hashPassword).toHaveBeenCalledWith('StrongP@ss123!');
    expect(insertCredential).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: USER_ID,
        type: 'password',
        data: { hash: 'hashed-password' },
      }),
    );
  });

  it('should return tokens on successful registration', async () => {
    const result = await authService.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(result.tokens.accessToken).toBe('access-token-jwt');
    expect(result.tokens.refreshToken).toBe('raw-refresh-token');
    expect(result.tokens.expiresIn).toBe(900);
  });

  it('should throw ValidationError when provided slug is taken', async () => {
    findTenantBySlug.mockResolvedValue(mockTenant());

    await expect(
      authService.registerTenant(
        {
          organizationName: 'Acme Corp',
          slug: 'acme-corp',
          email: 'admin@acme.com',
          password: 'StrongP@ss123!',
          displayName: 'Admin User',
        },
        '127.0.0.1',
        'test-agent',
      ),
    ).rejects.toThrow('Slug is already taken.');
  });

  it('should throw ValidationError when email is already registered', async () => {
    findUserByEmail.mockResolvedValue(mockUser());

    await expect(
      authService.registerTenant(
        {
          organizationName: 'Acme Corp',
          email: 'existing@acme.com',
          password: 'StrongP@ss123!',
          displayName: 'Admin User',
        },
        '127.0.0.1',
        'test-agent',
      ),
    ).rejects.toThrow('Email is already registered.');
  });

  it('should auto-generate slug from organization name when slug not provided', async () => {
    await authService.registerTenant(
      {
        organizationName: 'My Awesome Org',
        email: 'admin@awesome.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(insertTenant).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ slug: 'my-awesome-org' }),
    );
  });

  it('should deduplicate auto-generated slug when taken', async () => {
    findTenantBySlug
      .mockResolvedValueOnce(mockTenant())   // 'acme-corp' is taken
      .mockResolvedValueOnce(undefined);      // 'acme-corp-2' is free

    await authService.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(insertTenant).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ slug: 'acme-corp-2' }),
    );
  });

  it('should write admin and member OpenFGA tuples on tenant (not system:platform)', async () => {
    const mockAuthzClient = { writeTuple: vi.fn().mockResolvedValue(undefined) };
    const authzDeps = { ...deps, authzClient: mockAuthzClient as never };
    const svc = createAuthService(authzDeps);

    await svc.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(mockAuthzClient.writeTuple).toHaveBeenCalledTimes(2);
    expect(mockAuthzClient.writeTuple).toHaveBeenCalledWith({
      user: `user:${USER_ID}`,
      relation: 'admin',
      object: `tenant:${TENANT_ID}`,
    });
    expect(mockAuthzClient.writeTuple).toHaveBeenCalledWith({
      user: `user:${USER_ID}`,
      relation: 'member',
      object: `tenant:${TENANT_ID}`,
    });
    // SECURITY: Must NOT write system:platform admin
    expect(mockAuthzClient.writeTuple).not.toHaveBeenCalledWith(
      expect.objectContaining({ object: 'system:platform' }),
    );
  });

  it('should succeed even if OpenFGA writeTuple fails', async () => {
    const mockAuthzClient = {
      writeTuple: vi.fn().mockRejectedValue(new Error('OpenFGA down')),
    };
    const authzDeps = { ...deps, authzClient: mockAuthzClient as never };
    const svc = createAuthService(authzDeps);

    const result = await svc.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(result.tokens.accessToken).toBe('access-token-jwt');
  });

  it('should succeed when authzClient is undefined', async () => {
    const result = await authService.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(result.tokens.accessToken).toBe('access-token-jwt');
  });

  it('should insert audit log with correct action', async () => {
    await authService.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(insertAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'auth.tenant.registered',
        resource: 'tenant',
        outcome: 'success',
      }),
    );
  });

  it('should use provided slug when given', async () => {
    await authService.registerTenant(
      {
        organizationName: 'Acme Corp',
        slug: 'custom-slug',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    expect(insertTenant).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ slug: 'custom-slug' }),
    );
  });

  it('should sanitize tenant and user in response (no sensitive fields)', async () => {
    const result = await authService.registerTenant(
      {
        organizationName: 'Acme Corp',
        email: 'admin@acme.com',
        password: 'StrongP@ss123!',
        displayName: 'Admin User',
      },
      '127.0.0.1',
      'test-agent',
    );

    // Tenant should have expected public fields
    expect(result.tenant).toHaveProperty('id');
    expect(result.tenant).toHaveProperty('name');
    expect(result.tenant).toHaveProperty('slug');

    // User should have expected public fields and NOT contain password hash
    expect(result.user).toHaveProperty('id');
    expect(result.user).toHaveProperty('email');
    expect(result.user).toHaveProperty('displayName');
    expect(result.user).not.toHaveProperty('password');
    expect(result.user).not.toHaveProperty('hash');
  });
});

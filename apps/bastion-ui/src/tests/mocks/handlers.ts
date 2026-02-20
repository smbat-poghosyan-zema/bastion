import { http, HttpResponse } from 'msw';

const TEST_ACCESS_TOKEN =
  'eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.' +
  btoa(
    JSON.stringify({
      sub: 'user-123',
      email: 'test@example.com',
      display_name: 'Test User',
      tenant_id: 'tenant-456',
      exp: Math.floor(Date.now() / 1000) + 900,
    }),
  ) +
  '.fake-signature';

const TEST_REFRESH_TOKEN = 'test-refresh-token';

const tokenResponse = {
  accessToken: TEST_ACCESS_TOKEN,
  tokenType: 'Bearer' as const,
  expiresIn: 900,
  refreshToken: TEST_REFRESH_TOKEN,
};

export const handlers = [
  // Sign in — success
  http.post('/api/v1/auth/sign-in', async ({ request }) => {
    const body = (await request.json()) as { email: string; password: string };
    if (body.email === 'mfa@example.com') {
      return HttpResponse.json({
        mfaRequired: true,
        mfaChallengeToken: 'mfa-challenge-token',
        availableMethods: ['totp'],
      });
    }
    if (body.password === 'wrong-password') {
      return HttpResponse.json(
        { error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid credentials', statusCode: 401 } },
        { status: 401 },
      );
    }
    return HttpResponse.json(tokenResponse);
  }),

  // Sign up — success
  http.post('/api/v1/auth/sign-up', () => {
    return HttpResponse.json(tokenResponse);
  }),

  // Register tenant — success
  http.post('/api/v1/auth/register-tenant', () => {
    return HttpResponse.json(
      {
        data: {
          tokens: {
            accessToken: TEST_ACCESS_TOKEN,
            tokenType: 'Bearer',
            expiresIn: 900,
            refreshToken: TEST_REFRESH_TOKEN,
          },
          tenant: { id: 'tenant-new', name: 'Test Org', slug: 'test-org', plan: 'free' },
          user: { id: 'user-new', email: 'test@example.com', displayName: 'Test User' },
        },
      },
      { status: 201 },
    );
  }),

  // Refresh token
  http.post('/api/v1/auth/refresh', async ({ request }) => {
    const body = (await request.json()) as { refreshToken: string };
    if (body.refreshToken === 'expired-refresh') {
      return HttpResponse.json(
        { error: { code: 'AUTH_REFRESH_EXPIRED', message: 'Refresh token expired', statusCode: 401 } },
        { status: 401 },
      );
    }
    return HttpResponse.json(tokenResponse);
  }),

  // Logout
  http.post('/api/v1/auth/logout', () => {
    return HttpResponse.json({ success: true });
  }),

  // MFA verify
  http.post('/api/v1/mfa/verify', async ({ request }) => {
    const body = (await request.json()) as { mfaChallengeToken: string; method: string; code: string };
    if (body.code === '000000') {
      return HttpResponse.json(
        { error: { code: 'MFA_INVALID_CODE', message: 'Invalid verification code', statusCode: 401 } },
        { status: 401 },
      );
    }
    return HttpResponse.json(tokenResponse);
  }),

  // MFA status
  http.get('/api/v1/mfa/status', () => {
    return HttpResponse.json({
      totpEnabled: false,
      backupCodesEnabled: false,
      backupCodesRemaining: 0,
    });
  }),

  // MFA TOTP enroll
  http.post('/api/v1/mfa/totp/enroll', () => {
    return HttpResponse.json({
      secret: 'JBSWY3DPEHPK3PXP',
      uri: 'otpauth://totp/Bastion:test@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Bastion',
      enrollmentToken: 'enroll-token-123',
    });
  }),

  // MFA TOTP verify enrollment
  http.post('/api/v1/mfa/totp/verify', async ({ request }) => {
    const body = (await request.json()) as { enrollmentToken: string; code: string };
    if (body.code === '000000') {
      return HttpResponse.json(
        { error: { code: 'MFA_INVALID_CODE', message: 'Invalid verification code', statusCode: 400 } },
        { status: 400 },
      );
    }
    return HttpResponse.json({ message: 'TOTP enrolled successfully' });
  }),

  // MFA TOTP disable
  http.delete('/api/v1/mfa/totp', () => {
    return HttpResponse.json({ message: 'TOTP disabled successfully' });
  }),

  // MFA backup codes
  http.post('/api/v1/mfa/backup-codes', () => {
    return HttpResponse.json({
      codes: ['code-001', 'code-002', 'code-003', 'code-004', 'code-005', 'code-006', 'code-007', 'code-008'],
    });
  }),

  // Password reset request
  http.post('/api/v1/auth/password-reset/request', () => {
    return HttpResponse.json({ message: 'If an account exists, a reset link has been sent.' });
  }),

  // Password reset confirm
  http.post('/api/v1/auth/password-reset/confirm', async ({ request }) => {
    const body = (await request.json()) as { token: string; newPassword: string };
    if (body.token === 'invalid-token') {
      return HttpResponse.json(
        { error: { code: 'AUTH_INVALID_TOKEN', message: 'Invalid or expired token', statusCode: 400 } },
        { status: 400 },
      );
    }
    return HttpResponse.json({ message: 'Password reset successfully' });
  }),

  // Email verify
  http.post('/api/v1/auth/verify-email', async ({ request }) => {
    const body = (await request.json()) as { token: string };
    if (body.token === 'invalid-token') {
      return HttpResponse.json(
        { error: { code: 'AUTH_INVALID_TOKEN', message: 'Invalid or expired token', statusCode: 400 } },
        { status: 400 },
      );
    }
    return HttpResponse.json({ message: 'Email verified successfully' });
  }),

  // Sessions: List all
  http.get('/api/v1/sessions', ({ request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json(
        { error: { code: 'AUTH_UNAUTHORIZED', message: 'Unauthorized', statusCode: 401 } },
        { status: 401 },
      );
    }
    return HttpResponse.json({
      sessions: [
        {
          id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
          userId: 'user-123',
          tenantId: 'tenant-456',
          ipAddress: '192.168.1.100',
          userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          expiresAt: '2025-06-15T10:00:00Z',
          createdAt: '2025-01-15T08:00:00Z',
          lastActiveAt: '2025-01-15T09:30:00Z',
        },
        {
          id: 'b2c3d4e5-f6a7-8901-bcde-f12345678901',
          userId: 'user-123',
          tenantId: 'tenant-456',
          ipAddress: '10.0.0.5',
          userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
          expiresAt: '2025-06-20T14:00:00Z',
          createdAt: '2025-01-14T12:00:00Z',
          lastActiveAt: '2025-01-15T07:00:00Z',
        },
      ],
    });
  }),

  // Sessions: Get single
  http.get('/api/v1/sessions/:sessionId', ({ params }) => {
    return HttpResponse.json({
      session: {
        id: params['sessionId'],
        userId: 'user-123',
        tenantId: 'tenant-456',
        ipAddress: '192.168.1.100',
        userAgent: 'Chrome/120',
        expiresAt: '2025-06-15T10:00:00Z',
        createdAt: '2025-01-15T08:00:00Z',
        lastActiveAt: '2025-01-15T09:30:00Z',
      },
    });
  }),

  // Sessions: Revoke single
  http.delete('/api/v1/sessions/:sessionId', () => {
    return HttpResponse.json({ success: true });
  }),

  // Sessions: Revoke all
  http.delete('/api/v1/sessions', () => {
    return HttpResponse.json({ destroyed: 2 });
  }),

  // Admin: List users (paginated)
  http.get('/api/v1/admin/users', ({ request }) => {
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? '1');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    return HttpResponse.json({
      data: [
        {
          id: 'user-001',
          email: 'alice@example.com',
          emailVerified: true,
          displayName: 'Alice Smith',
          avatarUrl: null,
          status: 'active',
          tenantId: 'tenant-456',
          metadata: {},
          createdAt: '2025-01-15T10:00:00Z',
          updatedAt: '2025-01-15T10:00:00Z',
        },
        {
          id: 'user-002',
          email: 'bob@example.com',
          emailVerified: false,
          displayName: 'Bob Jones',
          avatarUrl: null,
          status: 'inactive',
          tenantId: 'tenant-456',
          metadata: {},
          createdAt: '2025-02-20T12:00:00Z',
          updatedAt: '2025-02-20T12:00:00Z',
        },
      ],
      pagination: { page, limit, total: 2, totalPages: 1 },
    });
  }),

  // Admin: Get current user (must be before :id wildcard)
  http.get('/api/v1/admin/users/me', () => {
    return HttpResponse.json({
      data: {
        id: 'user-123',
        email: 'test@example.com',
        displayName: 'Test User',
        platformRole: 'platform_admin',
      },
    });
  }),

  // Admin: Get current user's tenants (must be before :id wildcard)
  http.get('/api/v1/admin/users/me/tenants', () => {
    return HttpResponse.json({
      data: [
        {
          id: 'tenant-456',
          name: 'Acme Corp',
          slug: 'acme-corp',
          plan: 'pro',
          settings: { features: {} },
          createdAt: '2025-01-01T00:00:00Z',
          updatedAt: '2025-01-15T00:00:00Z',
        },
        {
          id: 'tenant-789',
          name: 'Beta Inc',
          slug: 'beta-inc',
          plan: 'free',
          settings: { features: {} },
          createdAt: '2025-02-01T00:00:00Z',
          updatedAt: '2025-02-10T00:00:00Z',
        },
      ],
    });
  }),

  // Admin: Get single user
  http.get('/api/v1/admin/users/:id', ({ params }) => {
    const { id } = params;
    return HttpResponse.json({
      data: {
        id,
        email: 'alice@example.com',
        emailVerified: true,
        displayName: 'Alice Smith',
        avatarUrl: null,
        status: 'active',
        tenantId: 'tenant-456',
        metadata: {},
        createdAt: '2025-01-15T10:00:00Z',
        updatedAt: '2025-01-15T10:00:00Z',
      },
    });
  }),

  // Admin: Create user
  http.post('/api/v1/admin/users', async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        id: 'user-new-001',
        email: body['email'],
        emailVerified: body['emailVerified'] ?? false,
        displayName: body['displayName'],
        avatarUrl: null,
        status: body['status'] ?? 'active',
        tenantId: 'tenant-456',
        metadata: body['metadata'] ?? {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  // Admin: Update user
  http.patch('/api/v1/admin/users/:id', async ({ params, request }) => {
    const { id } = params;
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        id,
        email: body['email'] ?? 'alice@example.com',
        emailVerified: body['emailVerified'] ?? true,
        displayName: body['displayName'] ?? 'Alice Smith',
        avatarUrl: body['avatarUrl'] ?? null,
        status: body['status'] ?? 'active',
        tenantId: 'tenant-456',
        metadata: {},
        createdAt: '2025-01-15T10:00:00Z',
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  // Admin: Delete user
  http.delete('/api/v1/admin/users/:id', () => {
    return HttpResponse.json({ success: true });
  }),

  // Admin: Promote user to platform admin
  http.post('/api/v1/admin/users/:id/promote-platform-admin', ({ params }) => {
    const { id } = params;
    return HttpResponse.json({
      data: {
        id,
        email: 'alice@example.com',
        emailVerified: true,
        displayName: 'Alice Smith',
        avatarUrl: null,
        status: 'active',
        tenantId: 'tenant-456',
        metadata: {},
        isPlatformAdmin: true,
        createdAt: '2025-01-15T10:00:00Z',
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  // Admin: Demote user from platform admin
  http.post('/api/v1/admin/users/:id/demote-platform-admin', ({ params }) => {
    const { id } = params;
    return HttpResponse.json({
      data: {
        id,
        email: 'alice@example.com',
        emailVerified: true,
        displayName: 'Alice Smith',
        avatarUrl: null,
        status: 'active',
        tenantId: 'tenant-456',
        metadata: {},
        isPlatformAdmin: false,
        createdAt: '2025-01-15T10:00:00Z',
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  // Admin: Get user roles
  http.get('/api/v1/admin/users/:id/roles', () => {
    return HttpResponse.json({
      data: [
        {
          id: 'role-001',
          tenantId: 'tenant-456',
          name: 'admin',
          description: 'Full administrator access',
          isSystem: true,
          createdAt: '2025-01-01T00:00:00Z',
        },
      ],
    });
  }),

  // Admin: Assign role
  http.post('/api/v1/admin/roles/assign', () => {
    return HttpResponse.json({ success: true });
  }),

  // Admin: Remove role
  http.post('/api/v1/admin/roles/remove', () => {
    return HttpResponse.json({ success: true });
  }),

  // Admin: List all roles
  http.get('/api/v1/admin/roles', () => {
    return HttpResponse.json({
      data: [
        {
          id: 'role-001',
          tenantId: 'tenant-456',
          name: 'admin',
          description: 'Full administrator access',
          isSystem: true,
          createdAt: '2025-01-01T00:00:00Z',
        },
        {
          id: 'role-002',
          tenantId: 'tenant-456',
          name: 'viewer',
          description: 'Read-only access',
          isSystem: false,
          createdAt: '2025-01-01T00:00:00Z',
        },
      ],
    });
  }),

  // Admin: List clients
  http.get('/api/v1/admin/clients', () => {
    return HttpResponse.json({
      data: [
        {
          id: 'client-001',
          name: 'Web App',
          type: 'spa',
          redirectUris: ['https://app.example.com/callback'],
          allowedScopes: ['openid', 'profile', 'email'],
          tenantId: 'tenant-456',
          settings: {
            refreshTokenEnabled: true,
            refreshTokenTTL: 604800,
            accessTokenTTL: 900,
            dpopRequired: false,
            mfaRequired: false,
            allowedGrantTypes: ['authorization_code', 'refresh_token'],
          },
          createdAt: '2025-01-10T10:00:00Z',
          updatedAt: '2025-01-10T10:00:00Z',
        },
        {
          id: 'client-002',
          name: 'Mobile App',
          type: 'mobile',
          redirectUris: ['myapp://callback', 'myapp://auth'],
          allowedScopes: ['openid', 'offline_access'],
          tenantId: 'tenant-456',
          settings: {
            refreshTokenEnabled: true,
            refreshTokenTTL: 604800,
            accessTokenTTL: 900,
            dpopRequired: false,
            mfaRequired: true,
            allowedGrantTypes: ['authorization_code', 'refresh_token'],
          },
          createdAt: '2025-02-15T10:00:00Z',
          updatedAt: '2025-02-15T10:00:00Z',
        },
      ],
    });
  }),

  // Admin: Get single client
  http.get('/api/v1/admin/clients/:id', ({ params }) => {
    const { id } = params;
    return HttpResponse.json({
      data: {
        id,
        name: 'Web App',
        type: 'spa',
        redirectUris: ['https://app.example.com/callback'],
        allowedScopes: ['openid', 'profile', 'email'],
        tenantId: 'tenant-456',
        settings: {
          refreshTokenEnabled: true,
          refreshTokenTTL: 604800,
          accessTokenTTL: 900,
          dpopRequired: false,
          mfaRequired: false,
          allowedGrantTypes: ['authorization_code', 'refresh_token'],
        },
        createdAt: '2025-01-10T10:00:00Z',
        updatedAt: '2025-01-10T10:00:00Z',
      },
    });
  }),

  // Admin: Create client
  http.post('/api/v1/admin/clients', async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        id: 'client-new-001',
        clientSecret: 'super-secret-value-shown-once',
        name: body['name'],
        type: body['type'],
        redirectUris: body['redirectUris'],
        allowedScopes: body['allowedScopes'],
        tenantId: 'tenant-456',
        settings: body['settings'] ?? {
          refreshTokenEnabled: true,
          refreshTokenTTL: 604800,
          accessTokenTTL: 900,
          dpopRequired: false,
          mfaRequired: false,
          allowedGrantTypes: ['authorization_code', 'refresh_token'],
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  // Admin: Delete client
  http.delete('/api/v1/admin/clients/:id', () => {
    return HttpResponse.json({ success: true });
  }),

  // Admin: Get single tenant
  http.get('/api/v1/admin/tenants/:id', ({ params }) => {
    const { id } = params;
    return HttpResponse.json({
      data: {
        id,
        name: 'Acme Corp',
        slug: 'acme-corp',
        plan: 'pro',
        settings: { features: {} },
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-15T00:00:00Z',
      },
    });
  }),

  // Admin: Create tenant
  http.post('/api/v1/admin/tenants', async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        id: 'tenant-new-001',
        name: body['name'],
        slug: body['slug'],
        plan: body['plan'] ?? 'free',
        settings: body['settings'] ?? { features: {} },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  // Admin: Update tenant
  http.patch('/api/v1/admin/tenants/:id', async ({ params, request }) => {
    const { id } = params;
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        id,
        name: (body['name'] as string) ?? 'Acme Corp',
        slug: 'acme-corp',
        plan: (body['plan'] as string) ?? 'pro',
        settings: (body['settings'] as Record<string, unknown>) ?? { features: {} },
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  // Admin: Delete tenant
  http.delete('/api/v1/admin/tenants/:id', () => {
    return HttpResponse.json({ success: true });
  }),

  // Admin: Get single role
  http.get('/api/v1/admin/roles/:id', ({ params }) => {
    const { id } = params;
    return HttpResponse.json({
      data: {
        id,
        tenantId: 'tenant-456',
        name: 'admin',
        description: 'Full administrator access',
        isSystem: true,
        createdAt: '2025-01-01T00:00:00Z',
      },
    });
  }),

  // Admin: Create role
  http.post('/api/v1/admin/roles', async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        id: 'role-new-001',
        tenantId: 'tenant-456',
        name: body['name'],
        description: body['description'] ?? '',
        isSystem: false,
        createdAt: new Date().toISOString(),
      },
    });
  }),

  // Admin: Delete role
  http.delete('/api/v1/admin/roles/:id', () => {
    return HttpResponse.json({ success: true });
  }),

  // Admin: Create permission
  http.post('/api/v1/admin/permissions', async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        id: 'perm-new-001',
        name: body['name'],
        description: body['description'],
        resource: body['resource'],
        action: body['action'],
      },
    });
  }),

  // Admin: Platform users (platform admins only)
  http.get('/api/v1/admin/platform/users', ({ request }) => {
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? '1');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    return HttpResponse.json({
      data: [
        {
          id: 'u1',
          email: 'admin@acme.test',
          displayName: 'Admin',
          status: 'active',
          tenantId: 'tenant-1',
          tenantName: 'Acme Corp',
          tenantSlug: 'acme-corp',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
        {
          id: 'u2',
          email: 'user@other.test',
          displayName: 'Other User',
          status: 'active',
          tenantId: 'tenant-2',
          tenantName: 'Other Org',
          tenantSlug: 'other-org',
          createdAt: '2026-01-15T00:00:00Z',
          updatedAt: '2026-01-15T00:00:00Z',
        },
      ],
      pagination: { page, limit, total: 2, totalPages: 1 },
    });
  }),

  // Admin: Platform clients (platform admins only)
  http.get('/api/v1/admin/platform/clients', ({ request }) => {
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? '1');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    return HttpResponse.json({
      data: [
        {
          id: 'c1',
          name: 'Web App',
          type: 'spa',
          tenantId: 'tenant-1',
          tenantName: 'Acme Corp',
          tenantSlug: 'acme-corp',
          createdAt: '2026-01-01T00:00:00Z',
        },
        {
          id: 'c2',
          name: 'Mobile App',
          type: 'mobile',
          tenantId: 'tenant-2',
          tenantName: 'Other Org',
          tenantSlug: 'other-org',
          createdAt: '2026-02-01T00:00:00Z',
        },
      ],
      pagination: { page, limit, total: 2, totalPages: 1 },
    });
  }),

  // Admin: Platform stats (platform admins only)
  http.get('/api/v1/admin/platform/stats', () => {
    return HttpResponse.json({
      data: {
        totalUsers: 42,
        totalClients: 8,
        totalRoles: 12,
        totalSessions: 156,
        totalTenants: 3,
      },
    });
  }),

  // Admin: List tenants (paginated)
  http.get('/api/v1/admin/tenants', ({ request }) => {
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? '1');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    return HttpResponse.json({
      data: [
        {
          id: 'tenant-456',
          name: 'Acme Corp',
          slug: 'acme-corp',
          plan: 'pro',
          settings: { features: {} },
          createdAt: '2025-01-01T00:00:00Z',
          updatedAt: '2025-01-15T00:00:00Z',
        },
        {
          id: 'tenant-789',
          name: 'Beta Inc',
          slug: 'beta-inc',
          plan: 'free',
          settings: { features: {} },
          createdAt: '2025-02-01T00:00:00Z',
          updatedAt: '2025-02-10T00:00:00Z',
        },
      ],
      pagination: { page, limit, total: 2, totalPages: 1 },
    });
  }),

  // Social Auth: Authorize
  http.post('/api/v1/auth/social/authorize', () => {
    return HttpResponse.json({
      redirectUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=mock-state&client_id=test',
    });
  }),

  // Social Auth: Exchange ticket
  http.post('/api/v1/auth/social/exchange-ticket', async ({ request }) => {
    const body = (await request.json()) as { ticket: string };
    if (body.ticket === 'invalid-ticket') {
      return HttpResponse.json(
        { error: { code: 'AUTH_INVALID_SOCIAL_TICKET', message: 'Invalid or expired social auth ticket', statusCode: 401 } },
        { status: 401 },
      );
    }
    return HttpResponse.json(tokenResponse);
  }),

  // Social Auth: List linked accounts
  http.get('/api/v1/auth/social/accounts', ({ request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json(
        { error: { code: 'AUTH_UNAUTHORIZED', message: 'Unauthorized', statusCode: 401 } },
        { status: 401 },
      );
    }
    return HttpResponse.json({
      accounts: [
        {
          id: 'fi-001',
          provider: 'google',
          providerEmail: 'user@gmail.com',
          createdAt: '2025-01-15T10:00:00Z',
          lastUsedAt: '2025-02-01T12:00:00Z',
        },
      ],
    });
  }),

  // Social Auth: Unlink account
  http.delete('/api/v1/auth/social/accounts/:id', () => {
    return HttpResponse.json({ success: true });
  }),
];

export { TEST_ACCESS_TOKEN, TEST_REFRESH_TOKEN };

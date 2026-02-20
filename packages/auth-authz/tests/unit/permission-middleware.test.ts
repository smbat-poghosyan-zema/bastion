import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthorizationError } from '@bastion/auth-types';

import {
  requirePermission,
  requireAnyPermission,
  requireAllPermissions,
} from '../../src/middleware/permission-middleware.js';
import type { PermissionMiddlewareDeps } from '../../src/middleware/permission-middleware.js';
import type { AuthzClient } from '../../src/client/openfga-client.js';
import type { Logger, PermissionContext } from '../../src/types.js';

interface MockRequest {
  userId: string;
  tenantId: string;
  resourceId: string;
}

function createMockLogger(): Logger {
  return {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  };
}

function createMockAuthzClient(): AuthzClient {
  return {
    check: vi.fn(),
    batchCheck: vi.fn(),
    listObjects: vi.fn(),
    listRelations: vi.fn(),
    writeTuple: vi.fn(),
    deleteTuple: vi.fn(),
    writeModel: vi.fn(),
    initializeStore: vi.fn(),
  };
}

function createDeps(): PermissionMiddlewareDeps<MockRequest> & {
  authzClient: AuthzClient;
  logger: Logger;
} {
  const authzClient = createMockAuthzClient();
  const logger = createMockLogger();

  return {
    authzClient,
    extractContext: (req: MockRequest): PermissionContext => ({
      userId: req.userId,
      tenantId: req.tenantId,
    }),
    logger,
  };
}

function createRequest(overrides?: Partial<MockRequest>): MockRequest {
  return {
    userId: 'user-123',
    tenantId: 'tenant-456',
    resourceId: 'resource-789',
    ...overrides,
  };
}

function extractObject(req: MockRequest): string {
  return `api_resource:${req.resourceId}`;
}

describe('requirePermission', () => {
  let deps: ReturnType<typeof createDeps>;

  beforeEach(() => {
    deps = createDeps();
  });

  it('should not throw when the user has the required permission', async () => {
    vi.mocked(deps.authzClient.check).mockResolvedValue(true);

    const middleware = requirePermission(deps, 'can_read', extractObject);
    const request = createRequest();

    await expect(middleware(request)).resolves.toBeUndefined();

    expect(deps.authzClient.check).toHaveBeenCalledWith({
      user: 'user:user-123',
      relation: 'can_read',
      object: 'api_resource:resource-789',
    });
  });

  it('should throw AuthorizationError when the user lacks the required permission', async () => {
    vi.mocked(deps.authzClient.check).mockResolvedValue(false);

    const middleware = requirePermission(deps, 'can_write', extractObject);
    const request = createRequest();

    await expect(middleware(request)).rejects.toThrow(AuthorizationError);
  });

  it('should throw with AUTHZ_PERMISSION_DENIED code when denied', async () => {
    vi.mocked(deps.authzClient.check).mockResolvedValue(false);

    const middleware = requirePermission(deps, 'can_write', extractObject);

    try {
      await middleware(createRequest());
      expect.fail('Should have thrown');
    } catch (error) {
      expect((error as AuthorizationError).code).toBe('AUTHZ_PERMISSION_DENIED');
    }
  });

  it('should include relation and object in error context', async () => {
    vi.mocked(deps.authzClient.check).mockResolvedValue(false);

    const middleware = requirePermission(deps, 'can_delete', extractObject);

    try {
      await middleware(createRequest());
      expect.fail('Should have thrown');
    } catch (error) {
      const authzError = error as AuthorizationError;
      expect(authzError.context).toEqual({
        relation: 'can_delete',
        object: 'api_resource:resource-789',
      });
    }
  });

  it('should log debug messages on successful check', async () => {
    vi.mocked(deps.authzClient.check).mockResolvedValue(true);

    const middleware = requirePermission(deps, 'can_read', extractObject);
    await middleware(createRequest());

    expect(deps.logger.debug).toHaveBeenCalledTimes(2);
  });

  it('should log warn on permission denied', async () => {
    vi.mocked(deps.authzClient.check).mockResolvedValue(false);

    const middleware = requirePermission(deps, 'can_read', extractObject);

    try {
      await middleware(createRequest());
    } catch {
      // expected
    }

    expect(deps.logger.warn).toHaveBeenCalled();
  });

  it('should propagate errors from authzClient.check', async () => {
    vi.mocked(deps.authzClient.check).mockRejectedValue(new Error('check failed'));

    const middleware = requirePermission(deps, 'can_read', extractObject);

    await expect(middleware(createRequest())).rejects.toThrow('check failed');
  });

  it('should use the correct user format with prefix', async () => {
    vi.mocked(deps.authzClient.check).mockResolvedValue(true);

    const middleware = requirePermission(deps, 'can_read', extractObject);
    await middleware(createRequest({ userId: 'special-user' }));

    expect(deps.authzClient.check).toHaveBeenCalledWith(
      expect.objectContaining({ user: 'user:special-user' }),
    );
  });
});

describe('requireAnyPermission', () => {
  let deps: ReturnType<typeof createDeps>;

  beforeEach(() => {
    deps = createDeps();
  });

  it('should not throw when at least one permission is granted', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_write',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAnyPermission(deps, ['can_read', 'can_write'], extractObject);

    await expect(middleware(createRequest())).resolves.toBeUndefined();
  });

  it('should throw AuthorizationError when all permissions are denied', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_write',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAnyPermission(deps, ['can_read', 'can_write'], extractObject);

    await expect(middleware(createRequest())).rejects.toThrow(AuthorizationError);
  });

  it('should throw with AUTHZ_PERMISSION_DENIED code when all denied', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAnyPermission(deps, ['can_read'], extractObject);

    try {
      await middleware(createRequest());
      expect.fail('Should have thrown');
    } catch (error) {
      expect((error as AuthorizationError).code).toBe('AUTHZ_PERMISSION_DENIED');
    }
  });

  it('should throw AuthorizationError when relations array is empty', async () => {
    const middleware = requireAnyPermission(deps, [], extractObject);

    await expect(middleware(createRequest())).rejects.toThrow(AuthorizationError);
  });

  it('should throw with AUTHZ_NO_PERMISSIONS_SPECIFIED code when no relations', async () => {
    const middleware = requireAnyPermission(deps, [], extractObject);

    try {
      await middleware(createRequest());
      expect.fail('Should have thrown');
    } catch (error) {
      expect((error as AuthorizationError).code).toBe('AUTHZ_NO_PERMISSIONS_SPECIFIED');
    }
  });

  it('should call batchCheck with correct parameters', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_write',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAnyPermission(deps, ['can_read', 'can_write'], extractObject);
    await middleware(createRequest());

    expect(deps.authzClient.batchCheck).toHaveBeenCalledWith([
      { user: 'user:user-123', relation: 'can_read', object: 'api_resource:resource-789' },
      { user: 'user:user-123', relation: 'can_write', object: 'api_resource:resource-789' },
    ]);
  });

  it('should include relations in error context when denied', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAnyPermission(deps, ['can_read'], extractObject);

    try {
      await middleware(createRequest());
      expect.fail('Should have thrown');
    } catch (error) {
      const authzError = error as AuthorizationError;
      expect(authzError.context).toEqual({
        relations: ['can_read'],
        object: 'api_resource:resource-789',
      });
    }
  });

  it('should log warn when all permissions denied', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAnyPermission(deps, ['can_read'], extractObject);

    try {
      await middleware(createRequest());
    } catch {
      // expected
    }

    expect(deps.logger.warn).toHaveBeenCalled();
  });

  it('should not throw when the first permission is allowed', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_write',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAnyPermission(deps, ['can_read', 'can_write'], extractObject);

    await expect(middleware(createRequest())).resolves.toBeUndefined();
  });

  it('should propagate errors from authzClient.batchCheck', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockRejectedValue(new Error('batch failed'));

    const middleware = requireAnyPermission(deps, ['can_read'], extractObject);

    await expect(middleware(createRequest())).rejects.toThrow('batch failed');
  });
});

describe('requireAllPermissions', () => {
  let deps: ReturnType<typeof createDeps>;

  beforeEach(() => {
    deps = createDeps();
  });

  it('should not throw when all permissions are granted', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_write',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAllPermissions(deps, ['can_read', 'can_write'], extractObject);

    await expect(middleware(createRequest())).resolves.toBeUndefined();
  });

  it('should throw AuthorizationError when any permission is denied', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_write',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAllPermissions(deps, ['can_read', 'can_write'], extractObject);

    await expect(middleware(createRequest())).rejects.toThrow(AuthorizationError);
  });

  it('should throw with AUTHZ_PERMISSION_DENIED code when denied', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAllPermissions(deps, ['can_read'], extractObject);

    try {
      await middleware(createRequest());
      expect.fail('Should have thrown');
    } catch (error) {
      expect((error as AuthorizationError).code).toBe('AUTHZ_PERMISSION_DENIED');
    }
  });

  it('should throw AuthorizationError when relations array is empty', async () => {
    const middleware = requireAllPermissions(deps, [], extractObject);

    await expect(middleware(createRequest())).rejects.toThrow(AuthorizationError);
  });

  it('should throw with AUTHZ_NO_PERMISSIONS_SPECIFIED code when no relations', async () => {
    const middleware = requireAllPermissions(deps, [], extractObject);

    try {
      await middleware(createRequest());
      expect.fail('Should have thrown');
    } catch (error) {
      expect((error as AuthorizationError).code).toBe('AUTHZ_NO_PERMISSIONS_SPECIFIED');
    }
  });

  it('should include denied relations in error context', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_write',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_delete',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAllPermissions(
      deps,
      ['can_read', 'can_write', 'can_delete'],
      extractObject,
    );

    try {
      await middleware(createRequest());
      expect.fail('Should have thrown');
    } catch (error) {
      const authzError = error as AuthorizationError;
      expect(authzError.context).toEqual({
        deniedRelations: ['can_write', 'can_delete'],
        object: 'api_resource:resource-789',
      });
    }
  });

  it('should call batchCheck with correct parameters', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_write',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAllPermissions(deps, ['can_read', 'can_write'], extractObject);
    await middleware(createRequest());

    expect(deps.authzClient.batchCheck).toHaveBeenCalledWith([
      { user: 'user:user-123', relation: 'can_read', object: 'api_resource:resource-789' },
      { user: 'user:user-123', relation: 'can_write', object: 'api_resource:resource-789' },
    ]);
  });

  it('should log warn when some permissions denied', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAllPermissions(deps, ['can_read'], extractObject);

    try {
      await middleware(createRequest());
    } catch {
      // expected
    }

    expect(deps.logger.warn).toHaveBeenCalled();
  });

  it('should throw when all permissions are denied', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
      {
        allowed: false,
        request: {
          user: 'user:user-123',
          relation: 'can_write',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAllPermissions(deps, ['can_read', 'can_write'], extractObject);

    await expect(middleware(createRequest())).rejects.toThrow(AuthorizationError);
  });

  it('should propagate errors from authzClient.batchCheck', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockRejectedValue(new Error('batch failed'));

    const middleware = requireAllPermissions(deps, ['can_read'], extractObject);

    await expect(middleware(createRequest())).rejects.toThrow('batch failed');
  });

  it('should log debug on success', async () => {
    vi.mocked(deps.authzClient.batchCheck).mockResolvedValue([
      {
        allowed: true,
        request: {
          user: 'user:user-123',
          relation: 'can_read',
          object: 'api_resource:resource-789',
        },
      },
    ]);

    const middleware = requireAllPermissions(deps, ['can_read'], extractObject);
    await middleware(createRequest());

    expect(deps.logger.debug).toHaveBeenCalledTimes(2);
  });
});

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { InternalError } from '@bastion/auth-types';

import { createAuthzClient } from '../../src/client/openfga-client.js';
import type { AuthzClient } from '../../src/client/openfga-client.js';
import type { Logger } from '../../src/types.js';

// WHY: We mock the OpenFGA SDK to test our wrapper in isolation
vi.mock('@openfga/sdk', () => {
  const MockOpenFgaClient = vi.fn();
  MockOpenFgaClient.prototype.check = vi.fn();
  MockOpenFgaClient.prototype.batchCheck = vi.fn();
  MockOpenFgaClient.prototype.listObjects = vi.fn();
  MockOpenFgaClient.prototype.listRelations = vi.fn();
  MockOpenFgaClient.prototype.write = vi.fn();
  MockOpenFgaClient.prototype.writeAuthorizationModel = vi.fn();
  MockOpenFgaClient.prototype.createStore = vi.fn();
  MockOpenFgaClient.prototype.storeId = '';
  MockOpenFgaClient.prototype.authorizationModelId = '';

  return { OpenFgaClient: MockOpenFgaClient };
});

import { OpenFgaClient } from '@openfga/sdk';

function createMockLogger(): Logger {
  return {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  };
}

function getMockInstance(): InstanceType<typeof OpenFgaClient> {
  // SAFETY: We know the constructor was called, so instances[0] exists
  return (
    OpenFgaClient as unknown as { mock: { instances: Array<InstanceType<typeof OpenFgaClient>> } }
  ).mock.instances[0] as InstanceType<typeof OpenFgaClient>;
}

describe('createAuthzClient', () => {
  let client: AuthzClient;
  let logger: Logger;
  let mockFga: InstanceType<typeof OpenFgaClient>;

  beforeEach(() => {
    vi.clearAllMocks();

    logger = createMockLogger();
    client = createAuthzClient({
      config: {
        apiUrl: 'http://localhost:8080',
        storeId: 'store-123',
        authorizationModelId: 'model-456',
      },
      logger,
    });
    mockFga = getMockInstance();
  });

  it('should create an OpenFgaClient with the correct configuration', () => {
    expect(OpenFgaClient).toHaveBeenCalledWith({
      apiUrl: 'http://localhost:8080',
      storeId: 'store-123',
      authorizationModelId: 'model-456',
    });
  });

  it('should create a client without authorizationModelId when not provided', () => {
    vi.clearAllMocks();
    createAuthzClient({
      config: { apiUrl: 'http://localhost:8080', storeId: 'store-abc' },
      logger,
    });
    expect(OpenFgaClient).toHaveBeenCalledWith({
      apiUrl: 'http://localhost:8080',
      storeId: 'store-abc',
      authorizationModelId: undefined,
    });
  });

  describe('check', () => {
    it('should return true when the user is allowed', async () => {
      vi.mocked(mockFga.check).mockResolvedValue({ allowed: true });

      const result = await client.check({
        user: 'user:abc',
        relation: 'can_read',
        object: 'api_resource:xyz',
      });

      expect(result).toBe(true);
      expect(mockFga.check).toHaveBeenCalledWith({
        user: 'user:abc',
        relation: 'can_read',
        object: 'api_resource:xyz',
      });
    });

    it('should return false when the user is not allowed', async () => {
      vi.mocked(mockFga.check).mockResolvedValue({ allowed: false });

      const result = await client.check({
        user: 'user:abc',
        relation: 'can_write',
        object: 'api_resource:xyz',
      });

      expect(result).toBe(false);
    });

    it('should return false when allowed is undefined', async () => {
      vi.mocked(mockFga.check).mockResolvedValue({} as { allowed: boolean });

      const result = await client.check({
        user: 'user:abc',
        relation: 'can_read',
        object: 'api_resource:xyz',
      });

      expect(result).toBe(false);
    });

    it('should throw InternalError when the SDK throws', async () => {
      vi.mocked(mockFga.check).mockRejectedValue(new Error('Network error'));

      await expect(
        client.check({ user: 'user:abc', relation: 'can_read', object: 'api_resource:xyz' }),
      ).rejects.toThrow(InternalError);

      expect(logger.error).toHaveBeenCalled();
    });

    it('should throw InternalError with correct code when SDK throws', async () => {
      vi.mocked(mockFga.check).mockRejectedValue(new Error('timeout'));

      try {
        await client.check({ user: 'user:abc', relation: 'can_read', object: 'api_resource:xyz' });
        expect.fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(InternalError);
        expect((error as InternalError).code).toBe('AUTHZ_CHECK_FAILED');
      }
    });

    it('should handle non-Error thrown values', async () => {
      vi.mocked(mockFga.check).mockRejectedValue('string error');

      await expect(
        client.check({ user: 'user:abc', relation: 'can_read', object: 'api_resource:xyz' }),
      ).rejects.toThrow(InternalError);
    });

    it('should log debug messages on check', async () => {
      vi.mocked(mockFga.check).mockResolvedValue({ allowed: true });

      await client.check({ user: 'user:abc', relation: 'can_read', object: 'api_resource:xyz' });

      expect(logger.debug).toHaveBeenCalledTimes(2);
    });
  });

  describe('batchCheck', () => {
    it('should return empty array for empty input', async () => {
      const results = await client.batchCheck([]);

      expect(results).toEqual([]);
      expect(mockFga.batchCheck).not.toHaveBeenCalled();
    });

    it('should return results for each check request', async () => {
      const requests = [
        { user: 'user:abc', relation: 'can_read', object: 'api_resource:xyz' },
        { user: 'user:abc', relation: 'can_write', object: 'api_resource:xyz' },
      ];

      vi.mocked(mockFga.batchCheck).mockResolvedValue({
        result: [
          {
            allowed: true,
            request: {
              user: 'user:abc',
              relation: 'can_read',
              object: 'api_resource:xyz',
              correlationId: '0',
            },
            correlationId: '0',
          },
          {
            allowed: false,
            request: {
              user: 'user:abc',
              relation: 'can_write',
              object: 'api_resource:xyz',
              correlationId: '1',
            },
            correlationId: '1',
          },
        ],
      });

      const results = await client.batchCheck(requests);

      expect(results).toHaveLength(2);
      expect(results[0]?.allowed).toBe(true);
      expect(results[0]?.request).toEqual(requests[0]);
      expect(results[1]?.allowed).toBe(false);
      expect(results[1]?.request).toEqual(requests[1]);
    });

    it('should throw InternalError when SDK throws', async () => {
      vi.mocked(mockFga.batchCheck).mockRejectedValue(new Error('batch failed'));

      await expect(
        client.batchCheck([{ user: 'user:abc', relation: 'can_read', object: 'api_resource:xyz' }]),
      ).rejects.toThrow(InternalError);

      expect(logger.error).toHaveBeenCalled();
    });

    it('should throw InternalError with correct code on failure', async () => {
      vi.mocked(mockFga.batchCheck).mockRejectedValue(new Error('fail'));

      try {
        await client.batchCheck([
          { user: 'user:abc', relation: 'can_read', object: 'api_resource:xyz' },
        ]);
        expect.fail('Should have thrown');
      } catch (error) {
        expect((error as InternalError).code).toBe('AUTHZ_BATCH_CHECK_FAILED');
      }
    });

    it('should handle non-Error thrown values', async () => {
      vi.mocked(mockFga.batchCheck).mockRejectedValue(42);

      await expect(
        client.batchCheck([{ user: 'user:abc', relation: 'can_read', object: 'api_resource:xyz' }]),
      ).rejects.toThrow(InternalError);
    });
  });

  describe('listObjects', () => {
    it('should return list of object IDs', async () => {
      vi.mocked(mockFga.listObjects).mockResolvedValue({
        objects: ['api_resource:a', 'api_resource:b'],
      });

      const result = await client.listObjects({
        user: 'user:abc',
        relation: 'can_read',
        type: 'api_resource',
      });

      expect(result).toEqual(['api_resource:a', 'api_resource:b']);
      expect(mockFga.listObjects).toHaveBeenCalledWith({
        user: 'user:abc',
        relation: 'can_read',
        type: 'api_resource',
      });
    });

    it('should return empty array when no objects match', async () => {
      vi.mocked(mockFga.listObjects).mockResolvedValue({ objects: [] });

      const result = await client.listObjects({
        user: 'user:abc',
        relation: 'can_read',
        type: 'api_resource',
      });

      expect(result).toEqual([]);
    });

    it('should throw InternalError when SDK throws', async () => {
      vi.mocked(mockFga.listObjects).mockRejectedValue(new Error('fail'));

      await expect(
        client.listObjects({ user: 'user:abc', relation: 'can_read', type: 'api_resource' }),
      ).rejects.toThrow(InternalError);
    });

    it('should throw with correct error code on failure', async () => {
      vi.mocked(mockFga.listObjects).mockRejectedValue(new Error('fail'));

      try {
        await client.listObjects({ user: 'user:abc', relation: 'can_read', type: 'api_resource' });
        expect.fail('Should have thrown');
      } catch (error) {
        expect((error as InternalError).code).toBe('AUTHZ_LIST_OBJECTS_FAILED');
      }
    });

    it('should handle non-Error thrown values', async () => {
      vi.mocked(mockFga.listObjects).mockRejectedValue('string error');

      await expect(
        client.listObjects({ user: 'user:abc', relation: 'can_read', type: 'api_resource' }),
      ).rejects.toThrow(InternalError);
    });
  });

  describe('listRelations', () => {
    it('should return list of relation names', async () => {
      vi.mocked(mockFga.listRelations).mockResolvedValue({
        relations: ['can_read', 'can_write'],
      });

      const result = await client.listRelations({
        user: 'user:abc',
        object: 'api_resource:xyz',
        relations: ['can_read', 'can_write', 'can_delete'],
      });

      expect(result).toEqual(['can_read', 'can_write']);
      expect(mockFga.listRelations).toHaveBeenCalledWith({
        user: 'user:abc',
        object: 'api_resource:xyz',
        relations: ['can_read', 'can_write', 'can_delete'],
      });
    });

    it('should return empty array when no relations match', async () => {
      vi.mocked(mockFga.listRelations).mockResolvedValue({ relations: [] });

      const result = await client.listRelations({
        user: 'user:abc',
        object: 'api_resource:xyz',
        relations: ['can_read'],
      });

      expect(result).toEqual([]);
    });

    it('should throw InternalError when SDK throws', async () => {
      vi.mocked(mockFga.listRelations).mockRejectedValue(new Error('fail'));

      await expect(
        client.listRelations({
          user: 'user:abc',
          object: 'api_resource:xyz',
          relations: ['can_read'],
        }),
      ).rejects.toThrow(InternalError);
    });

    it('should throw with correct error code on failure', async () => {
      vi.mocked(mockFga.listRelations).mockRejectedValue(new Error('fail'));

      try {
        await client.listRelations({
          user: 'user:abc',
          object: 'api_resource:xyz',
          relations: ['can_read'],
        });
        expect.fail('Should have thrown');
      } catch (error) {
        expect((error as InternalError).code).toBe('AUTHZ_LIST_RELATIONS_FAILED');
      }
    });

    it('should handle non-Error thrown values', async () => {
      vi.mocked(mockFga.listRelations).mockRejectedValue(null);

      await expect(
        client.listRelations({
          user: 'user:abc',
          object: 'api_resource:xyz',
          relations: ['can_read'],
        }),
      ).rejects.toThrow(InternalError);
    });
  });

  describe('writeTuple', () => {
    it('should write a relationship tuple', async () => {
      vi.mocked(mockFga.write).mockResolvedValue({});

      await client.writeTuple({
        user: 'user:abc',
        relation: 'viewer',
        object: 'application:app1',
      });

      expect(mockFga.write).toHaveBeenCalledWith({
        writes: [{ user: 'user:abc', relation: 'viewer', object: 'application:app1' }],
      });
      expect(logger.info).toHaveBeenCalled();
    });

    it('should throw InternalError when SDK throws', async () => {
      vi.mocked(mockFga.write).mockRejectedValue(new Error('write failed'));

      await expect(
        client.writeTuple({ user: 'user:abc', relation: 'viewer', object: 'application:app1' }),
      ).rejects.toThrow(InternalError);
    });

    it('should throw with correct error code on failure', async () => {
      vi.mocked(mockFga.write).mockRejectedValue(new Error('fail'));

      try {
        await client.writeTuple({
          user: 'user:abc',
          relation: 'viewer',
          object: 'application:app1',
        });
        expect.fail('Should have thrown');
      } catch (error) {
        expect((error as InternalError).code).toBe('AUTHZ_WRITE_TUPLE_FAILED');
      }
    });

    it('should handle non-Error thrown values', async () => {
      vi.mocked(mockFga.write).mockRejectedValue({ status: 500 });

      await expect(
        client.writeTuple({ user: 'user:abc', relation: 'viewer', object: 'application:app1' }),
      ).rejects.toThrow(InternalError);
    });
  });

  describe('deleteTuple', () => {
    it('should delete a relationship tuple', async () => {
      vi.mocked(mockFga.write).mockResolvedValue({});

      await client.deleteTuple({
        user: 'user:abc',
        relation: 'viewer',
        object: 'application:app1',
      });

      expect(mockFga.write).toHaveBeenCalledWith({
        deletes: [{ user: 'user:abc', relation: 'viewer', object: 'application:app1' }],
      });
      expect(logger.info).toHaveBeenCalled();
    });

    it('should throw InternalError when SDK throws', async () => {
      vi.mocked(mockFga.write).mockRejectedValue(new Error('delete failed'));

      await expect(
        client.deleteTuple({ user: 'user:abc', relation: 'viewer', object: 'application:app1' }),
      ).rejects.toThrow(InternalError);
    });

    it('should throw with correct error code on failure', async () => {
      vi.mocked(mockFga.write).mockRejectedValue(new Error('fail'));

      try {
        await client.deleteTuple({
          user: 'user:abc',
          relation: 'viewer',
          object: 'application:app1',
        });
        expect.fail('Should have thrown');
      } catch (error) {
        expect((error as InternalError).code).toBe('AUTHZ_DELETE_TUPLE_FAILED');
      }
    });

    it('should handle non-Error thrown values', async () => {
      vi.mocked(mockFga.write).mockRejectedValue(undefined);

      await expect(
        client.deleteTuple({ user: 'user:abc', relation: 'viewer', object: 'application:app1' }),
      ).rejects.toThrow(InternalError);
    });
  });

  describe('writeModel', () => {
    it('should write the authorization model and return model ID', async () => {
      vi.mocked(mockFga.writeAuthorizationModel).mockResolvedValue({
        authorization_model_id: 'new-model-id',
      });

      const modelId = await client.writeModel({
        schema_version: '1.1',
        type_definitions: [{ type: 'user' }],
      });

      expect(modelId).toBe('new-model-id');
      expect(mockFga.writeAuthorizationModel).toHaveBeenCalledWith({
        schema_version: '1.1',
        type_definitions: [{ type: 'user' }],
      });
      expect(logger.info).toHaveBeenCalled();
    });

    it('should throw InternalError when SDK throws', async () => {
      vi.mocked(mockFga.writeAuthorizationModel).mockRejectedValue(new Error('write model failed'));

      await expect(
        client.writeModel({ schema_version: '1.1', type_definitions: [] }),
      ).rejects.toThrow(InternalError);
    });

    it('should throw with correct error code on failure', async () => {
      vi.mocked(mockFga.writeAuthorizationModel).mockRejectedValue(new Error('fail'));

      try {
        await client.writeModel({ schema_version: '1.1', type_definitions: [] });
        expect.fail('Should have thrown');
      } catch (error) {
        expect((error as InternalError).code).toBe('AUTHZ_WRITE_MODEL_FAILED');
      }
    });

    it('should handle non-Error thrown values', async () => {
      vi.mocked(mockFga.writeAuthorizationModel).mockRejectedValue('fail');

      await expect(
        client.writeModel({ schema_version: '1.1', type_definitions: [] }),
      ).rejects.toThrow(InternalError);
    });
  });

  describe('initializeStore', () => {
    it('should create store and write model, returning both IDs', async () => {
      vi.mocked(mockFga.createStore).mockResolvedValue({
        id: 'new-store-id',
        name: 'bastion',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      vi.mocked(mockFga.writeAuthorizationModel).mockResolvedValue({
        authorization_model_id: 'new-model-id',
      });

      const result = await client.initializeStore('bastion', {
        schema_version: '1.1',
        type_definitions: [{ type: 'user' }],
      });

      expect(result.storeId).toBe('new-store-id');
      expect(result.authorizationModelId).toBe('new-model-id');
      expect(mockFga.createStore).toHaveBeenCalledWith({ name: 'bastion' });
      expect(logger.info).toHaveBeenCalledTimes(2);
    });

    it('should throw InternalError when createStore fails', async () => {
      vi.mocked(mockFga.createStore).mockRejectedValue(new Error('create store failed'));

      await expect(
        client.initializeStore('bastion', { schema_version: '1.1', type_definitions: [] }),
      ).rejects.toThrow(InternalError);
    });

    it('should throw InternalError when writeAuthorizationModel fails after store creation', async () => {
      vi.mocked(mockFga.createStore).mockResolvedValue({
        id: 'new-store-id',
        name: 'bastion',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      vi.mocked(mockFga.writeAuthorizationModel).mockRejectedValue(new Error('model write failed'));

      await expect(
        client.initializeStore('bastion', { schema_version: '1.1', type_definitions: [] }),
      ).rejects.toThrow(InternalError);
    });

    it('should throw with correct error code on failure', async () => {
      vi.mocked(mockFga.createStore).mockRejectedValue(new Error('fail'));

      try {
        await client.initializeStore('bastion', { schema_version: '1.1', type_definitions: [] });
        expect.fail('Should have thrown');
      } catch (error) {
        expect((error as InternalError).code).toBe('AUTHZ_INIT_STORE_FAILED');
      }
    });

    it('should handle non-Error thrown values', async () => {
      vi.mocked(mockFga.createStore).mockRejectedValue(null);

      await expect(
        client.initializeStore('bastion', { schema_version: '1.1', type_definitions: [] }),
      ).rejects.toThrow(InternalError);
    });
  });
});

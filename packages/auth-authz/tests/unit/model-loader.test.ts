import { describe, it, expect } from 'vitest';
import { ValidationError } from '@bastion/auth-types';

import { loadAuthorizationModel, validateModel } from '../../src/models/model-loader.js';
import type { AuthorizationModel } from '../../src/types.js';

describe('loadAuthorizationModel', () => {
  it('should load a valid authorization model from JSON', () => {
    const json = {
      schema_version: '1.1',
      type_definitions: [
        { type: 'user', relations: {}, metadata: null },
        {
          type: 'organization',
          relations: { member: { this: {} } },
          metadata: { relations: { member: { directly_related_user_types: [{ type: 'user' }] } } },
        },
      ],
    };

    const model = loadAuthorizationModel(json);

    expect(model.schema_version).toBe('1.1');
    expect(model.type_definitions).toHaveLength(2);
    expect(model.type_definitions[0]?.type).toBe('user');
    expect(model.type_definitions[1]?.type).toBe('organization');
  });

  it('should throw ValidationError when input is null', () => {
    expect(() => loadAuthorizationModel(null)).toThrow(ValidationError);
  });

  it('should throw ValidationError when input is undefined', () => {
    expect(() => loadAuthorizationModel(undefined)).toThrow(ValidationError);
  });

  it('should throw ValidationError when input is a string', () => {
    expect(() => loadAuthorizationModel('not an object')).toThrow(ValidationError);
  });

  it('should throw ValidationError when input is a number', () => {
    expect(() => loadAuthorizationModel(42)).toThrow(ValidationError);
  });

  it('should throw ValidationError when schema_version is missing', () => {
    expect(() => loadAuthorizationModel({ type_definitions: [] })).toThrow(ValidationError);
  });

  it('should throw ValidationError when schema_version is not a string', () => {
    expect(() => loadAuthorizationModel({ schema_version: 123, type_definitions: [] })).toThrow(
      ValidationError,
    );
  });

  it('should throw ValidationError when type_definitions is missing', () => {
    expect(() => loadAuthorizationModel({ schema_version: '1.1' })).toThrow(ValidationError);
  });

  it('should throw ValidationError when type_definitions is not an array', () => {
    expect(() =>
      loadAuthorizationModel({ schema_version: '1.1', type_definitions: 'not array' }),
    ).toThrow(ValidationError);
  });

  it('should throw ValidationError when a type definition is null', () => {
    expect(() =>
      loadAuthorizationModel({
        schema_version: '1.1',
        type_definitions: [null],
      }),
    ).toThrow(ValidationError);
  });

  it('should throw ValidationError when a type definition is not an object', () => {
    expect(() =>
      loadAuthorizationModel({
        schema_version: '1.1',
        type_definitions: ['not an object'],
      }),
    ).toThrow(ValidationError);
  });

  it('should throw ValidationError when a type definition has no type field', () => {
    expect(() =>
      loadAuthorizationModel({
        schema_version: '1.1',
        type_definitions: [{ relations: {} }],
      }),
    ).toThrow(ValidationError);
  });

  it('should throw ValidationError when a type definition has empty type string', () => {
    expect(() =>
      loadAuthorizationModel({
        schema_version: '1.1',
        type_definitions: [{ type: '' }],
      }),
    ).toThrow(ValidationError);
  });

  it('should throw ValidationError when a type definition type is a number', () => {
    expect(() =>
      loadAuthorizationModel({
        schema_version: '1.1',
        type_definitions: [{ type: 123 }],
      }),
    ).toThrow(ValidationError);
  });

  it('should include correct error code in ValidationError', () => {
    try {
      loadAuthorizationModel(null);
      expect.fail('Should have thrown');
    } catch (error) {
      expect((error as ValidationError).code).toBe('AUTHZ_MODEL_INVALID');
    }
  });

  it('should load a model with minimal type definitions', () => {
    const json = {
      schema_version: '1.1',
      type_definitions: [{ type: 'user' }],
    };

    const model = loadAuthorizationModel(json);
    expect(model.type_definitions).toHaveLength(1);
  });

  it('should throw ValidationError when type definition is undefined', () => {
    expect(() =>
      loadAuthorizationModel({
        schema_version: '1.1',
        type_definitions: [undefined],
      }),
    ).toThrow(ValidationError);
  });
});

describe('validateModel', () => {
  function createValidModel(overrides?: Partial<AuthorizationModel>): AuthorizationModel {
    return {
      schema_version: '1.1',
      type_definitions: [
        { type: 'user', relations: {}, metadata: null },
        { type: 'organization', relations: { member: { this: {} } }, metadata: {} },
        { type: 'application', relations: { viewer: { this: {} } }, metadata: {} },
        { type: 'tenant', relations: { admin: { this: {} } }, metadata: {} },
        { type: 'system', relations: { admin: { this: {} } }, metadata: {} },
        { type: 'api_resource', relations: { can_read: { this: {} } }, metadata: {} },
      ],
      ...overrides,
    };
  }

  it('should not throw for a valid model', () => {
    expect(() => validateModel(createValidModel())).not.toThrow();
  });

  it('should throw ValidationError when schema_version is wrong', () => {
    const model = createValidModel({ schema_version: '1.0' });

    expect(() => validateModel(model)).toThrow(ValidationError);
  });

  it('should throw ValidationError when user type is missing', () => {
    const model = createValidModel({
      type_definitions: [
        { type: 'organization', relations: { member: { this: {} } }, metadata: {} },
        { type: 'application', relations: { viewer: { this: {} } }, metadata: {} },
        { type: 'api_resource', relations: { can_read: { this: {} } }, metadata: {} },
      ],
    });

    expect(() => validateModel(model)).toThrow(ValidationError);
  });

  it('should throw ValidationError when organization type is missing', () => {
    const model = createValidModel({
      type_definitions: [
        { type: 'user', relations: {}, metadata: null },
        { type: 'application', relations: { viewer: { this: {} } }, metadata: {} },
        { type: 'api_resource', relations: { can_read: { this: {} } }, metadata: {} },
      ],
    });

    expect(() => validateModel(model)).toThrow(ValidationError);
  });

  it('should throw ValidationError when application type is missing', () => {
    const model = createValidModel({
      type_definitions: [
        { type: 'user', relations: {}, metadata: null },
        { type: 'organization', relations: { member: { this: {} } }, metadata: {} },
        { type: 'api_resource', relations: { can_read: { this: {} } }, metadata: {} },
      ],
    });

    expect(() => validateModel(model)).toThrow(ValidationError);
  });

  it('should throw ValidationError when api_resource type is missing', () => {
    const model = createValidModel({
      type_definitions: [
        { type: 'user', relations: {}, metadata: null },
        { type: 'organization', relations: { member: { this: {} } }, metadata: {} },
        { type: 'application', relations: { viewer: { this: {} } }, metadata: {} },
      ],
    });

    expect(() => validateModel(model)).toThrow(ValidationError);
  });

  it('should throw ValidationError when duplicate type definitions exist', () => {
    const model = createValidModel({
      type_definitions: [
        { type: 'user', relations: {}, metadata: null },
        { type: 'user', relations: {}, metadata: null },
        { type: 'organization', relations: { member: { this: {} } }, metadata: {} },
        { type: 'application', relations: { viewer: { this: {} } }, metadata: {} },
        { type: 'api_resource', relations: { can_read: { this: {} } }, metadata: {} },
      ],
    });

    expect(() => validateModel(model)).toThrow(ValidationError);
  });

  it('should throw ValidationError when user type has relations', () => {
    const model = createValidModel({
      type_definitions: [
        { type: 'user', relations: { friend: { this: {} } }, metadata: {} },
        { type: 'organization', relations: { member: { this: {} } }, metadata: {} },
        { type: 'application', relations: { viewer: { this: {} } }, metadata: {} },
        { type: 'api_resource', relations: { can_read: { this: {} } }, metadata: {} },
      ],
    });

    expect(() => validateModel(model)).toThrow(ValidationError);
  });

  it('should include correct error code in ValidationError', () => {
    const model = createValidModel({ schema_version: '2.0' });

    try {
      validateModel(model);
      expect.fail('Should have thrown');
    } catch (error) {
      expect((error as ValidationError).code).toBe('AUTHZ_MODEL_VALIDATION_FAILED');
    }
  });

  it('should collect multiple validation errors', () => {
    const model: AuthorizationModel = {
      schema_version: '2.0',
      type_definitions: [{ type: 'user', relations: { friend: { this: {} } }, metadata: {} }],
    };

    try {
      validateModel(model);
      expect.fail('Should have thrown');
    } catch (error) {
      const validationError = error as ValidationError;
      // Wrong version + missing org + missing app + missing api_resource + user has relations
      expect(validationError.details.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('should accept user type with null relations', () => {
    const model = createValidModel({
      type_definitions: [
        { type: 'user', relations: undefined, metadata: null },
        { type: 'organization', relations: { member: { this: {} } }, metadata: {} },
        { type: 'application', relations: { viewer: { this: {} } }, metadata: {} },
        { type: 'tenant', relations: { admin: { this: {} } }, metadata: {} },
        { type: 'system', relations: { admin: { this: {} } }, metadata: {} },
        { type: 'api_resource', relations: { can_read: { this: {} } }, metadata: {} },
      ],
    });

    expect(() => validateModel(model)).not.toThrow();
  });

  it('should accept user type with empty relations object', () => {
    const model = createValidModel({
      type_definitions: [
        { type: 'user', relations: {}, metadata: null },
        { type: 'organization', relations: { member: { this: {} } }, metadata: {} },
        { type: 'application', relations: { viewer: { this: {} } }, metadata: {} },
        { type: 'tenant', relations: { admin: { this: {} } }, metadata: {} },
        { type: 'system', relations: { admin: { this: {} } }, metadata: {} },
        { type: 'api_resource', relations: { can_read: { this: {} } }, metadata: {} },
      ],
    });

    expect(() => validateModel(model)).not.toThrow();
  });

  it('should accept additional custom types beyond required ones', () => {
    const model = createValidModel({
      type_definitions: [
        { type: 'user', relations: {}, metadata: null },
        { type: 'organization', relations: { member: { this: {} } }, metadata: {} },
        { type: 'application', relations: { viewer: { this: {} } }, metadata: {} },
        { type: 'tenant', relations: { admin: { this: {} } }, metadata: {} },
        { type: 'system', relations: { admin: { this: {} } }, metadata: {} },
        { type: 'api_resource', relations: { can_read: { this: {} } }, metadata: {} },
        { type: 'custom_type', relations: { viewer: { this: {} } }, metadata: {} },
      ],
    });

    expect(() => validateModel(model)).not.toThrow();
  });
});

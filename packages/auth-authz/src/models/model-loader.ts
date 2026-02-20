/**
 * Loads and validates OpenFGA authorization models from JSON files.
 *
 * @module model-loader
 */

import { ValidationError } from '@bastion/auth-types';

import type { AuthorizationModel, TypeDefinition } from '../types.js';

/** Required type names that must exist in every Bastion authorization model. */
const REQUIRED_TYPES = ['user', 'organization', 'application', 'tenant', 'system', 'api_resource'] as const;

/** The expected schema version for authorization models. */
const EXPECTED_SCHEMA_VERSION = '1.1';

/**
 * Loads an authorization model from a parsed JSON object.
 * Validates the model structure before returning.
 *
 * @param json - The parsed JSON object representing the model
 * @returns The validated authorization model
 * @throws ValidationError when the model structure is invalid
 */
export function loadAuthorizationModel(json: unknown): AuthorizationModel {
  if (json === null || json === undefined || typeof json !== 'object') {
    throw new ValidationError(
      'Authorization model must be a non-null object',
      [{ field: 'model', message: 'Expected a non-null object' }],
      'AUTHZ_MODEL_INVALID',
    );
  }

  const record = json as Record<string, unknown>;

  if (typeof record['schema_version'] !== 'string') {
    throw new ValidationError(
      'Authorization model must have a schema_version string',
      [{ field: 'schema_version', message: 'Expected a string' }],
      'AUTHZ_MODEL_INVALID',
    );
  }

  if (!Array.isArray(record['type_definitions'])) {
    throw new ValidationError(
      'Authorization model must have a type_definitions array',
      [{ field: 'type_definitions', message: 'Expected an array' }],
      'AUTHZ_MODEL_INVALID',
    );
  }

  const typeDefinitions = record['type_definitions'] as unknown[];

  for (let i = 0; i < typeDefinitions.length; i++) {
    const td = typeDefinitions[i];
    if (td === null || td === undefined || typeof td !== 'object') {
      throw new ValidationError(
        `Type definition at index ${String(i)} must be an object`,
        [{ field: `type_definitions[${String(i)}]`, message: 'Expected an object' }],
        'AUTHZ_MODEL_INVALID',
      );
    }

    const tdRecord = td as Record<string, unknown>;
    if (typeof tdRecord['type'] !== 'string' || tdRecord['type'].length === 0) {
      throw new ValidationError(
        `Type definition at index ${String(i)} must have a non-empty type string`,
        [{ field: `type_definitions[${String(i)}].type`, message: 'Expected a non-empty string' }],
        'AUTHZ_MODEL_INVALID',
      );
    }
  }

  const model: AuthorizationModel = {
    schema_version: record['schema_version'] as string,
    type_definitions: typeDefinitions as TypeDefinition[],
  };

  return model;
}

/**
 * Validates that an authorization model meets Bastion's requirements.
 * Checks schema version, required types, and relation structure.
 *
 * @param model - The authorization model to validate
 * @throws ValidationError when the model fails validation
 * @throws InternalError when an unexpected validation error occurs
 */
export function validateModel(model: AuthorizationModel): void {
  const errors: Array<{ field: string; message: string }> = [];

  if (model.schema_version !== EXPECTED_SCHEMA_VERSION) {
    errors.push({
      field: 'schema_version',
      message: `Expected "${EXPECTED_SCHEMA_VERSION}", got "${model.schema_version}"`,
    });
  }

  const typeNames = new Set(model.type_definitions.map((td) => td.type));

  for (const requiredType of REQUIRED_TYPES) {
    if (!typeNames.has(requiredType)) {
      errors.push({
        field: 'type_definitions',
        message: `Missing required type: ${requiredType}`,
      });
    }
  }

  // WHY: Duplicate type names would cause unpredictable behavior in OpenFGA
  if (typeNames.size !== model.type_definitions.length) {
    const seen = new Set<string>();
    for (const td of model.type_definitions) {
      if (seen.has(td.type)) {
        errors.push({
          field: 'type_definitions',
          message: `Duplicate type definition: ${td.type}`,
        });
      }
      seen.add(td.type);
    }
  }

  // WHY: The 'user' type must not have relations — it is a leaf type in OpenFGA
  const userType = model.type_definitions.find((td) => td.type === 'user');
  if (userType !== undefined) {
    const relations = userType.relations;
    if (relations !== undefined && relations !== null && Object.keys(relations).length > 0) {
      errors.push({
        field: 'type_definitions.user.relations',
        message: 'The "user" type must not have relations',
      });
    }
  }

  if (errors.length > 0) {
    throw new ValidationError(
      'Authorization model validation failed',
      errors,
      'AUTHZ_MODEL_VALIDATION_FAILED',
    );
  }
}

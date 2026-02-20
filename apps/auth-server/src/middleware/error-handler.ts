import { BastionError, InternalError, ValidationError } from '@bastion/auth-types';
import { ZodError } from 'zod';

import type { FastifyInstance } from 'fastify';

/** Normalized error payload consumed by the HTTP error handler. */
export interface NormalizedError {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly details?: ReadonlyArray<{ field: string; message: string }>;
}

/**
 * Installs Fastify's central error handler for Bastion API responses.
 *
 * @param fastify - Fastify application instance.
 */
export function registerErrorHandler(fastify: FastifyInstance): void {
  fastify.setErrorHandler((error, request, reply) => {
    const normalized = normalizeError(error);

    request.log.error(
      {
        code: normalized.code,
        statusCode: normalized.statusCode,
        requestId: request.id,
      },
      'Request failed.',
    );

    reply.header('x-request-id', request.id);
    reply.status(normalized.statusCode).send({
      error: {
        code: normalized.code,
        message: normalized.message,
        statusCode: normalized.statusCode,
        requestId: request.id,
        ...(normalized.details !== undefined ? { details: normalized.details } : {}),
      },
    });
  });
}

/**
 * Converts arbitrary errors into a safe HTTP response shape.
 *
 * @param error - Unknown thrown value.
 * @returns Normalized error metadata.
 */
export function normalizeError(error: unknown): NormalizedError {
  if (error instanceof ZodError) {
    const validationError = new ValidationError(
      'Request validation failed.',
      error.issues.map((issue) => ({
        field: issue.path.join('.') || 'request',
        message: issue.message,
      })),
      'REQUEST_VALIDATION_FAILED',
    );

    return {
      statusCode: validationError.statusCode,
      code: validationError.code,
      message: validationError.message,
      details: validationError.details,
    };
  }

  if (error instanceof BastionError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
      ...(error instanceof ValidationError ? { details: error.details } : {}),
    };
  }

  // SECURITY: Respect Fastify/plugin errors that carry their own statusCode
  // (e.g. @fastify/rate-limit 429 errors) while still hiding internal details.
  if (isFastifyError(error)) {
    return {
      statusCode: error.statusCode,
      code: error.code ?? `HTTP_${String(error.statusCode)}`,
      message: error.message,
    };
  }

  const internalError = new InternalError('Internal server error.', 'INTERNAL_ERROR');
  return {
    statusCode: internalError.statusCode,
    code: internalError.code,
    message: internalError.message,
  };
}

/**
 * Type guard for Fastify-generated errors with an explicit HTTP status code.
 *
 * @param error - Unknown thrown value.
 * @returns Whether the error has a numeric statusCode property.
 */
function isFastifyError(error: unknown): error is Error & { statusCode: number; code?: string } {
  return (
    error instanceof Error &&
    'statusCode' in error &&
    typeof (error as Record<string, unknown>).statusCode === 'number' &&
    (error as Record<string, unknown>).statusCode !== 500
  );
}

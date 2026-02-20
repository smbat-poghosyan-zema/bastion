/**
 * Base error class for all Bastion platform errors.
 *
 * @param message - Human-readable error description
 * @param code - Machine-readable error code (e.g., AUTH_INVALID_CREDENTIALS)
 * @param statusCode - HTTP status code
 * @param isOperational - Whether this error is expected (operational) vs a bug (programmer)
 * @param context - Additional structured context for logging
 */
export class BastionError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number,
    public readonly isOperational: boolean = true,
    public readonly context?: Record<string, unknown>,
  ) {
    super(message);
    this.name = this.constructor.name;
  }

  /**
   * Serializes the error to a JSON-safe object.
   * Excludes stack trace in production to prevent information leakage.
   *
   * @returns JSON-safe error representation
   */
  toJSON(): Record<string, unknown> {
    const json: Record<string, unknown> = {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      isOperational: this.isOperational,
    };

    if (this.context !== undefined) {
      json['context'] = this.context;
    }

    if (process.env['NODE_ENV'] !== 'production') {
      json['stack'] = this.stack;
    }

    return json;
  }
}

/**
 * Thrown when authentication fails (invalid credentials, expired tokens, etc.).
 *
 * @param message - Error description
 * @param code - Error code (defaults to AUTH_ERROR)
 * @param context - Additional context
 */
export class AuthenticationError extends BastionError {
  constructor(message: string, code: string = 'AUTH_ERROR', context?: Record<string, unknown>) {
    super(message, code, 401, true, context);
  }
}

/**
 * Thrown when the authenticated user lacks permission for the requested action.
 *
 * @param message - Error description
 * @param code - Error code (defaults to AUTHZ_ERROR)
 * @param context - Additional context
 */
export class AuthorizationError extends BastionError {
  constructor(message: string, code: string = 'AUTHZ_ERROR', context?: Record<string, unknown>) {
    super(message, code, 403, true, context);
  }
}

/**
 * Thrown when request input fails validation.
 *
 * @param message - Error description
 * @param details - Structured validation error details
 * @param code - Error code (defaults to VALIDATION_ERROR)
 * @param context - Additional context
 */
export class ValidationError extends BastionError {
  public readonly details: ReadonlyArray<{ field: string; message: string }>;

  constructor(
    message: string,
    details: ReadonlyArray<{ field: string; message: string }> = [],
    code: string = 'VALIDATION_ERROR',
    context?: Record<string, unknown>,
  ) {
    super(message, code, 400, true, context);
    this.details = details;
  }

  override toJSON(): Record<string, unknown> {
    return {
      ...super.toJSON(),
      details: this.details,
    };
  }
}

/**
 * Thrown when a client exceeds the rate limit for an endpoint.
 *
 * @param message - Error description
 * @param retryAfter - Seconds until the client can retry
 * @param code - Error code (defaults to RATE_LIMIT_ERROR)
 * @param context - Additional context
 */
export class RateLimitError extends BastionError {
  public readonly retryAfter: number;

  constructor(
    message: string,
    retryAfter: number,
    code: string = 'RATE_LIMIT_ERROR',
    context?: Record<string, unknown>,
  ) {
    super(message, code, 429, true, context);
    this.retryAfter = retryAfter;
  }

  override toJSON(): Record<string, unknown> {
    return {
      ...super.toJSON(),
      retryAfter: this.retryAfter,
    };
  }
}

/**
 * Thrown when a tenant-related operation fails (invalid tenant, disabled, etc.).
 *
 * @param message - Error description
 * @param code - Error code (defaults to TENANT_ERROR)
 * @param context - Additional context
 */
export class TenantError extends BastionError {
  constructor(message: string, code: string = 'TENANT_ERROR', context?: Record<string, unknown>) {
    super(message, code, 400, true, context);
  }
}

/**
 * Thrown when a requested resource is not found.
 *
 * @param message - Error description
 * @param code - Error code (defaults to NOT_FOUND)
 * @param context - Additional context
 */
export class NotFoundError extends BastionError {
  constructor(message: string, code: string = 'NOT_FOUND', context?: Record<string, unknown>) {
    super(message, code, 404, true, context);
  }
}

/**
 * Thrown when a request conflicts with existing state (e.g., duplicate email).
 *
 * @param message - Error description
 * @param code - Error code (defaults to CONFLICT)
 * @param context - Additional context
 */
export class ConflictError extends BastionError {
  constructor(message: string, code: string = 'CONFLICT', context?: Record<string, unknown>) {
    super(message, code, 409, true, context);
  }
}

/**
 * Thrown for unexpected internal errors (bugs, infrastructure failures).
 * isOperational is false by default — these represent programmer errors.
 *
 * @param message - Error description
 * @param code - Error code (defaults to INTERNAL_ERROR)
 * @param context - Additional context
 */
export class InternalError extends BastionError {
  constructor(message: string, code: string = 'INTERNAL_ERROR', context?: Record<string, unknown>) {
    super(message, code, 500, false, context);
  }
}

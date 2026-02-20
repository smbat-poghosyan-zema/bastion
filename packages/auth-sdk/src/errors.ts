import { BastionError } from '@bastion/auth-types';

/**
 * Error thrown by the Bastion SDK when an API request fails.
 *
 * @param message - Human-readable error description
 * @param code - Machine-readable error code from the API
 * @param statusCode - HTTP status code from the response
 * @param details - Optional validation error details
 * @param retryAfter - Optional seconds to wait before retrying (rate limiting)
 */
export class BastionApiError extends BastionError {
  public readonly details?: ReadonlyArray<{ field: string; message: string }> | undefined;
  public readonly retryAfter?: number | undefined;

  constructor(
    message: string,
    code: string,
    statusCode: number,
    details?: ReadonlyArray<{ field: string; message: string }>,
    retryAfter?: number,
  ) {
    super(message, code, statusCode, true);
    this.details = details;
    this.retryAfter = retryAfter;
  }

  /**
   * Serializes the error to a JSON-safe object.
   *
   * @returns JSON-safe error representation with details and retryAfter
   */
  override toJSON(): Record<string, unknown> {
    const json = super.toJSON();
    if (this.details !== undefined) {
      json['details'] = this.details;
    }
    if (this.retryAfter !== undefined) {
      json['retryAfter'] = this.retryAfter;
    }
    return json;
  }
}

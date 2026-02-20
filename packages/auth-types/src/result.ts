/** Represents a successful result containing a value of type T. */
interface Ok<T> {
  readonly _tag: 'Ok';
  readonly value: T;
}

/** Represents a failed result containing an error of type E. */
interface Err<E> {
  readonly _tag: 'Err';
  readonly error: E;
}

/** A discriminated union representing either success (Ok) or failure (Err). */
export type Result<T, E> = Ok<T> | Err<E>;

/**
 * Creates a successful Result containing the given value.
 *
 * @param value - The success value
 * @returns A Result in the Ok state
 */
export function ok<T>(value: T): Result<T, never> {
  return { _tag: 'Ok', value };
}

/**
 * Creates a failed Result containing the given error.
 *
 * @param error - The error value
 * @returns A Result in the Err state
 */
export function err<E>(error: E): Result<never, E> {
  return { _tag: 'Err', error };
}

/**
 * Type guard that checks if a Result is in the Ok state.
 *
 * @param result - The Result to check
 * @returns true if the Result is Ok
 */
export function isOk<T, E>(result: Result<T, E>): result is Ok<T> {
  return result._tag === 'Ok';
}

/**
 * Type guard that checks if a Result is in the Err state.
 *
 * @param result - The Result to check
 * @returns true if the Result is Err
 */
export function isErr<T, E>(result: Result<T, E>): result is Err<E> {
  return result._tag === 'Err';
}

/**
 * Extracts the value from an Ok Result, or throws if it is an Err.
 *
 * @param result - The Result to unwrap
 * @returns The contained value
 * @throws Error if the Result is Err
 */
export function unwrap<T, E>(result: Result<T, E>): T {
  if (isOk(result)) {
    return result.value;
  }
  throw new Error(`Called unwrap on an Err result: ${String(result.error)}`);
}

/**
 * Extracts the value from an Ok Result, or returns the provided default if Err.
 *
 * @param result - The Result to unwrap
 * @param defaultValue - Value to return if the Result is Err
 * @returns The contained value or the default
 */
export function unwrapOr<T, E>(result: Result<T, E>, defaultValue: T): T {
  if (isOk(result)) {
    return result.value;
  }
  return defaultValue;
}

/**
 * Transforms the Ok value of a Result using the provided function.
 * If the Result is Err, it is returned unchanged.
 *
 * @param result - The Result to map over
 * @param fn - Function to apply to the Ok value
 * @returns A new Result with the mapped value
 */
export function mapResult<T, U, E>(result: Result<T, E>, fn: (value: T) => U): Result<U, E> {
  if (isOk(result)) {
    return ok(fn(result.value));
  }
  return result;
}

/**
 * Transforms the Ok value of a Result using a function that itself returns a Result.
 * If the Result is Err, it is returned unchanged.
 *
 * @param result - The Result to flat-map over
 * @param fn - Function that returns a new Result
 * @returns The Result from the function, or the original Err
 */
export function flatMapResult<T, U, E>(
  result: Result<T, E>,
  fn: (value: T) => Result<U, E>,
): Result<U, E> {
  if (isOk(result)) {
    return fn(result.value);
  }
  return result;
}

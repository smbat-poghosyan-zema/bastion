import { ValidationError } from '@bastion/auth-types';

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_INITIAL_DELAY_MS = 100;
const DEFAULT_MAX_DELAY_MS = 5_000;
const DEFAULT_BACKOFF_MULTIPLIER = 2;

export type EventHandler<TEvent> = (event: TEvent) => Promise<void>;

export interface RetryAttemptContext<TEvent> {
  failedAttempt: number;
  nextAttempt: number;
  delayMs: number;
  error: unknown;
  event: TEvent;
}

export interface RetryHandlerConfig<TEvent> {
  handler: EventHandler<TEvent>;
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  backoffMultiplier?: number;
  sleep?: (delayMs: number) => Promise<void>;
  onRetry?: (context: RetryAttemptContext<TEvent>) => void | Promise<void>;
}

interface ResolvedRetryConfig<TEvent> {
  handler: EventHandler<TEvent>;
  maxAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
  sleep: (delayMs: number) => Promise<void>;
  onRetry?: (context: RetryAttemptContext<TEvent>) => void | Promise<void>;
}

/**
 * Wraps an event handler with retry behavior using exponential backoff.
 *
 * @param config - Retry handler configuration
 * @returns Event handler that retries on failure
 * @throws {ValidationError} When retry configuration is invalid
 */
export function createRetryHandler<TEvent>(
  config: RetryHandlerConfig<TEvent>,
): EventHandler<TEvent> {
  const resolvedConfig = resolveRetryConfig(config);

  return async (event: TEvent): Promise<void> => {
    await executeWithRetry(event, 1, resolvedConfig);
  };
}

async function executeWithRetry<TEvent>(
  event: TEvent,
  attempt: number,
  config: ResolvedRetryConfig<TEvent>,
): Promise<void> {
  try {
    await config.handler(event);
    return;
  } catch (error) {
    if (attempt >= config.maxAttempts) {
      throw error;
    }

    const delayMs = calculateDelay(
      attempt,
      config.initialDelayMs,
      config.backoffMultiplier,
      config.maxDelayMs,
    );

    await config.onRetry?.({
      failedAttempt: attempt,
      nextAttempt: attempt + 1,
      delayMs,
      error,
      event,
    });
    await config.sleep(delayMs);
    await executeWithRetry(event, attempt + 1, config);
  }
}

function calculateDelay(
  attempt: number,
  initialDelayMs: number,
  backoffMultiplier: number,
  maxDelayMs: number,
): number {
  const computedDelay = initialDelayMs * backoffMultiplier ** (attempt - 1);
  return Math.min(Math.floor(computedDelay), maxDelayMs);
}

function resolveRetryConfig<TEvent>(
  config: RetryHandlerConfig<TEvent>,
): ResolvedRetryConfig<TEvent> {
  const maxAttempts = config.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const initialDelayMs = config.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS;
  const maxDelayMs = config.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  const backoffMultiplier = config.backoffMultiplier ?? DEFAULT_BACKOFF_MULTIPLIER;

  assertPositiveInteger(maxAttempts, 'maxAttempts');
  assertNonNegativeInteger(initialDelayMs, 'initialDelayMs');
  assertNonNegativeInteger(maxDelayMs, 'maxDelayMs');
  assertMinimum(backoffMultiplier, 1, 'backoffMultiplier');

  const resolvedConfig: ResolvedRetryConfig<TEvent> = {
    handler: config.handler,
    maxAttempts,
    initialDelayMs,
    maxDelayMs,
    backoffMultiplier,
    sleep: config.sleep ?? sleepForDuration,
  };

  if (config.onRetry !== undefined) {
    resolvedConfig.onRetry = config.onRetry;
  }

  return resolvedConfig;
}

function sleepForDuration(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}

function assertPositiveInteger(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw invalidRetryConfigError(field);
  }
}

function assertNonNegativeInteger(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw invalidRetryConfigError(field);
  }
}

function assertMinimum(value: number, minimum: number, field: string): void {
  if (!Number.isFinite(value) || value < minimum) {
    throw invalidRetryConfigError(field);
  }
}

function invalidRetryConfigError(field: string): ValidationError {
  return new ValidationError(
    'Retry handler configuration is invalid.',
    [{ field, message: `Invalid value for ${field}.` }],
    'EVENT_RETRY_CONFIG_INVALID',
  );
}

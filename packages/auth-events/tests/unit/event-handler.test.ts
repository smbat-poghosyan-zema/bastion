import { ValidationError } from '@bastion/auth-types';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createRetryHandler } from '../../src/event-handler.js';

describe('event-handler', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('should retry with exponential backoff when handler fails before succeeding', async () => {
    const sleep = vi.fn(async (_delayMs: number): Promise<void> => {});
    const onRetry = vi.fn(
      async (_context: {
        failedAttempt: number;
        nextAttempt: number;
        delayMs: number;
        error: unknown;
        event: string;
      }): Promise<void> => {},
    );
    let invocationCount = 0;
    const handler = vi.fn(async (_event: string): Promise<void> => {
      invocationCount += 1;

      if (invocationCount < 3) {
        throw new Error(`failure-${invocationCount}`);
      }
    });

    const retryHandler = createRetryHandler({
      handler,
      maxAttempts: 4,
      initialDelayMs: 10,
      backoffMultiplier: 2,
      maxDelayMs: 100,
      sleep,
      onRetry,
    });

    await retryHandler('event-1');

    expect(handler).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenNthCalledWith(1, 10);
    expect(sleep).toHaveBeenNthCalledWith(2, 20);
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        failedAttempt: 1,
        nextAttempt: 2,
        delayMs: 10,
      }),
    );
  });

  it('should cap retry delay when exponential delay exceeds maxDelayMs', async () => {
    const sleep = vi.fn(async (_delayMs: number): Promise<void> => {});
    let invocationCount = 0;
    const handler = vi.fn(async (): Promise<void> => {
      invocationCount += 1;

      if (invocationCount < 4) {
        throw new Error('transient');
      }
    });

    const retryHandler = createRetryHandler({
      handler,
      maxAttempts: 4,
      initialDelayMs: 10,
      backoffMultiplier: 3,
      maxDelayMs: 25,
      sleep,
    });

    await retryHandler('event-2');

    expect(sleep).toHaveBeenNthCalledWith(1, 10);
    expect(sleep).toHaveBeenNthCalledWith(2, 25);
    expect(sleep).toHaveBeenNthCalledWith(3, 25);
  });

  it('should throw the last error when handler fails across all attempts', async () => {
    const sleep = vi.fn(async (_delayMs: number): Promise<void> => {});
    const handler = vi.fn(async (): Promise<void> => {
      throw new Error('permanent');
    });
    const retryHandler = createRetryHandler({
      handler,
      maxAttempts: 3,
      initialDelayMs: 5,
      sleep,
    });

    await expect(retryHandler('event-3')).rejects.toThrow('permanent');
    expect(handler).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('should execute using default sleep strategy when custom sleep is not provided', async () => {
    vi.useFakeTimers();

    let shouldFail = true;
    const handler = vi.fn(async (): Promise<void> => {
      if (shouldFail) {
        shouldFail = false;
        throw new Error('retry-once');
      }
    });
    const retryHandler = createRetryHandler({
      handler,
      maxAttempts: 2,
      initialDelayMs: 50,
    });

    const execution = retryHandler('event-4');
    await vi.advanceTimersByTimeAsync(50);
    await execution;

    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('should throw ValidationError when maxAttempts is less than one', () => {
    expect(() =>
      createRetryHandler({
        handler: async (): Promise<void> => {},
        maxAttempts: 0,
      }),
    ).toThrow(ValidationError);
  });

  it('should throw ValidationError when initialDelayMs is negative', () => {
    expect(() =>
      createRetryHandler({
        handler: async (): Promise<void> => {},
        initialDelayMs: -1,
      }),
    ).toThrow(ValidationError);
  });

  it('should throw ValidationError when maxDelayMs is negative', () => {
    expect(() =>
      createRetryHandler({
        handler: async (): Promise<void> => {},
        maxDelayMs: -1,
      }),
    ).toThrow(ValidationError);
  });

  it('should throw ValidationError when backoffMultiplier is less than one', () => {
    expect(() =>
      createRetryHandler({
        handler: async (): Promise<void> => {},
        backoffMultiplier: 0.5,
      }),
    ).toThrow(ValidationError);
  });
});

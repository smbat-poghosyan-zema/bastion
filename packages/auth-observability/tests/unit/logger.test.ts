import { PassThrough } from 'node:stream';

import { afterEach, describe, expect, it } from 'vitest';

import { createChildLogger, createLogger, isPrettyTransportEnabled } from '../../src/logger.js';

const WAIT_RETRIES = 20;
const WAIT_MS = 5;

afterEach(() => {
  delete process.env.LOG_LEVEL;
  delete process.env.NODE_ENV;
});

describe('isPrettyTransportEnabled', () => {
  it('should return true when environment is development and no override is provided', () => {
    expect(isPrettyTransportEnabled('development')).toBe(true);
  });

  it('should return false when environment is production and no override is provided', () => {
    expect(isPrettyTransportEnabled('production')).toBe(false);
  });

  it('should respect explicit prettyPrint override when provided', () => {
    expect(isPrettyTransportEnabled('production', true)).toBe(true);
    expect(isPrettyTransportEnabled('development', false)).toBe(false);
  });
});

describe('createLogger', () => {
  it('should throw TypeError when serviceName is empty', () => {
    expect(() => createLogger({ serviceName: '   ' })).toThrow(TypeError);
  });

  it('should redact sensitive fields when structured data is logged', async () => {
    const { stream, lines } = createCaptureStream();
    const logger = createLogger({
      serviceName: 'auth-service',
      environment: 'test',
      stream,
    });

    logger.info(
      {
        password: 'super-secret',
        req: {
          headers: {
            authorization: 'Bearer top-secret',
          },
        },
      },
      'test log',
    );

    const payload = await readSingleLogLine(lines);
    expect(payload.password).toBe('[REDACTED]');
    expect(toRecord(payload.req)?.headers).toEqual({ authorization: '[REDACTED]' });
  });

  it('should include parent and child bindings when creating child loggers', async () => {
    const { stream, lines } = createCaptureStream();
    const logger = createLogger({
      serviceName: 'auth-service',
      environment: 'test',
      stream,
      baseBindings: {
        region: 'us-east-1',
      },
    });

    const child = createChildLogger(logger, { requestId: 'req-123' });
    child.info('child log');

    const payload = await readSingleLogLine(lines);
    expect(payload.region).toBe('us-east-1');
    expect(payload.requestId).toBe('req-123');
  });

  it('should read a valid LOG_LEVEL environment variable when level is not provided', () => {
    process.env.LOG_LEVEL = 'debug';

    const { stream } = createCaptureStream();
    const logger = createLogger({
      serviceName: 'auth-service',
      environment: 'test',
      stream,
    });

    expect(logger.level).toBe('debug');
  });

  it('should fallback to info level when LOG_LEVEL is invalid', () => {
    process.env.LOG_LEVEL = 'not-a-level';

    const { stream } = createCaptureStream();
    const logger = createLogger({
      serviceName: 'auth-service',
      environment: 'test',
      stream,
    });

    expect(logger.level).toBe('info');
  });

  it('should create a logger with pretty transport when pretty logging is enabled', () => {
    const logger = createLogger({
      serviceName: 'auth-service',
      environment: 'development',
      prettyPrint: true,
    });

    logger.info('pretty log');
    expect(logger.level).toBe('info');
  });

  it('should skip pretty transport when pretty logging is disabled and no stream is provided', () => {
    const logger = createLogger({
      serviceName: 'auth-service',
      environment: 'production',
      prettyPrint: false,
    });

    expect(logger.level).toBe('info');
  });
});

function createCaptureStream(): { stream: PassThrough; lines: string[] } {
  const stream = new PassThrough();
  const lines: string[] = [];

  stream.on('data', (chunk: Buffer) => {
    lines.push(chunk.toString('utf-8'));
  });

  return { stream, lines };
}

async function readSingleLogLine(lines: string[]): Promise<Record<string, unknown>> {
  for (let retry = 0; retry < WAIT_RETRIES; retry += 1) {
    if (lines.length > 0) {
      return parseLog(lines[0]);
    }

    await sleep(WAIT_MS);
  }

  throw new Error('Expected logger output but no logs were emitted');
}

function parseLog(logLine: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(logLine);
  return toRecord(parsed) ?? {};
}

function toRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value;
  }

  return undefined;
}

function sleep(durationMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, durationMs);
  });
}

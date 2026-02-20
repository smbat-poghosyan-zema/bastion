import pino from 'pino';

import type {
  Bindings,
  DestinationStream,
  LevelWithSilent,
  Logger,
  LoggerOptions,
  TransportSingleOptions,
} from 'pino';

const DEFAULT_REDACT_CENSOR = '[REDACTED]';

/** Default redaction paths for sensitive security fields. */
export const DEFAULT_LOG_REDACT_PATHS = [
  'password',
  '*.password',
  'secret',
  '*.secret',
  'token',
  '*.token',
  'accessToken',
  '*.accessToken',
  'refreshToken',
  '*.refreshToken',
  'authorization',
  '*.authorization',
  'req.headers.authorization',
  'req.headers.cookie',
] as const;

/** Configuration options for the package logger. */
export interface CreateLoggerOptions {
  serviceName: string;
  environment?: string;
  level?: LevelWithSilent;
  prettyPrint?: boolean;
  redactPaths?: ReadonlyArray<string>;
  redactCensor?: string;
  baseBindings?: Bindings;
  stream?: DestinationStream;
}

/**
 * Decides if `pino-pretty` should be enabled.
 *
 * @param environment - Runtime environment name.
 * @param prettyPrint - Explicit pretty-print override.
 * @returns `true` when logs should be pretty-printed.
 */
export function isPrettyTransportEnabled(environment: string, prettyPrint?: boolean): boolean {
  if (prettyPrint !== undefined) {
    return prettyPrint;
  }

  return environment === 'development';
}

/**
 * Creates a child logger with extra contextual bindings.
 *
 * @param logger - Parent logger instance.
 * @param bindings - Structured fields to attach to all child log entries.
 * @returns Child logger instance.
 */
export function createChildLogger(logger: Logger, bindings: Bindings): Logger {
  return logger.child(bindings);
}

/**
 * Creates a configured Pino logger for Bastion services.
 *
 * @param options - Logger options including environment, level, and redaction.
 * @returns Configured `pino` logger.
 * @throws TypeError when `serviceName` is empty.
 */
export function createLogger(options: CreateLoggerOptions): Logger {
  if (options.serviceName.trim().length === 0) {
    throw new TypeError('Logger serviceName must not be empty');
  }

  const environment = options.environment ?? process.env.NODE_ENV ?? 'development';
  const loggerOptions = buildLoggerOptions(options, environment);

  if (options.stream) {
    return pino(loggerOptions, options.stream);
  }

  return pino(loggerOptions);
}

function buildLoggerOptions(options: CreateLoggerOptions, environment: string): LoggerOptions {
  const loggerOptions: LoggerOptions = {
    level: options.level ?? resolveLogLevel(process.env.LOG_LEVEL) ?? 'info',
    base: {
      service: options.serviceName,
      environment,
      ...options.baseBindings,
    },
    redact: {
      paths: [...(options.redactPaths ?? DEFAULT_LOG_REDACT_PATHS)],
      censor: options.redactCensor ?? DEFAULT_REDACT_CENSOR,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  };

  const transport = buildTransport(environment, options.prettyPrint, options.stream);
  if (transport) {
    loggerOptions.transport = transport;
  }

  return loggerOptions;
}

function resolveLogLevel(value: string | undefined): LevelWithSilent | undefined {
  if (!value || !isLogLevel(value)) {
    return undefined;
  }

  return value;
}

function isLogLevel(value: string): value is LevelWithSilent {
  return (
    value === 'fatal' ||
    value === 'error' ||
    value === 'warn' ||
    value === 'info' ||
    value === 'debug' ||
    value === 'trace' ||
    value === 'silent'
  );
}

function buildTransport(
  environment: string,
  prettyPrint: boolean | undefined,
  stream: DestinationStream | undefined,
): TransportSingleOptions | undefined {
  if (stream) {
    return undefined;
  }

  if (!isPrettyTransportEnabled(environment, prettyPrint)) {
    return undefined;
  }

  return {
    target: 'pino-pretty',
    options: {
      colorize: true,
      singleLine: true,
      translateTime: 'SYS:standard',
      ignore: 'pid,hostname',
    },
  };
}

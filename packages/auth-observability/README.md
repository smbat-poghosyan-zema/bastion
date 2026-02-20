# @bastion/auth-observability

## Purpose

`@bastion/auth-observability` provides shared observability primitives for Bastion services: structured logging with Pino, OpenTelemetry tracing bootstrap, metrics instruments, request-scoped context for Fastify, and structured audit logging.

## API

```typescript
// Logger
export interface CreateLoggerOptions {
  serviceName: string;
  environment?: string;
  level?: import('pino').LevelWithSilent;
  prettyPrint?: boolean;
  redactPaths?: ReadonlyArray<string>;
  redactCensor?: string;
  baseBindings?: import('pino').Bindings;
  stream?: import('pino').DestinationStream;
}
export function createLogger(options: CreateLoggerOptions): import('pino').Logger;
export function createChildLogger(
  logger: import('pino').Logger,
  bindings: import('pino').Bindings,
): import('pino').Logger;

// Tracing
export interface TracingConfig {
  serviceName: string;
  serviceVersion?: string;
  environment?: string;
  otlpEndpoint?: string;
  otlpHeaders?: Record<string, string>;
  autoInstrumentationsEnabled?: boolean;
}
export function initTracing(config: TracingConfig): Promise<{ shutdown(): Promise<void> }>;

// Metrics
export interface MetricsConfig {
  serviceName: string;
  meterVersion?: string;
}
export function createMetrics(config: MetricsConfig): {
  incrementRequestCount(attributes?: import('@opentelemetry/api').Attributes, value?: number): void;
  recordRequestDuration(
    durationMs: number,
    attributes?: import('@opentelemetry/api').Attributes,
  ): void;
  setActiveRequests(value: number, attributes?: import('@opentelemetry/api').Attributes): void;
};

// Request context
export function createRequestContext(): {
  run<T>(values: { requestId: string }, callback: () => T): T;
  get(): { requestId: string } | undefined;
  set(values: Record<string, unknown>): void;
};
export function createRequestContextPlugin(
  requestContext: ReturnType<typeof createRequestContext>,
): import('fastify').FastifyPluginAsync;

// Audit logger
export function createAuditLogger(config: {
  logger: {
    info(payload: Record<string, unknown>, message: string): void;
    warn(payload: Record<string, unknown>, message: string): void;
    child(bindings: import('pino').Bindings): unknown;
  };
  eventBus?: {
    publish(payload: Record<string, unknown>): void | Promise<unknown>;
  };
}): {
  log(event: {
    action: string;
    resourceType: string;
    outcome: 'success' | 'failure';
    metadata?: Record<string, unknown>;
  }): void;
};
```

## Usage

```typescript
import Fastify from 'fastify';

import {
  createAuditLogger,
  createLogger,
  createMetrics,
  createRequestContext,
  createRequestContextPlugin,
  initTracing,
} from '@bastion/auth-observability';

const logger = createLogger({
  serviceName: 'auth-server',
  environment: process.env.NODE_ENV,
});

await initTracing({
  serviceName: 'auth-server',
  serviceVersion: '1.0.0',
  otlpEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
});

const metrics = createMetrics({
  serviceName: 'auth-server',
  meterVersion: '1.0.0',
});

const requestContext = createRequestContext();
const app = Fastify({ logger });
await app.register(createRequestContextPlugin(requestContext));

const audit = createAuditLogger({
  logger,
  requestContext,
  eventBus: {
    publish: async (payload) => {
      logger.debug(payload, 'audit event published');
    },
  },
});

app.get('/health', async () => {
  metrics.incrementRequestCount({ route: '/health', method: 'GET' });
  audit.log({
    action: 'health.check',
    resourceType: 'service',
    outcome: 'success',
  });

  return { ok: true };
});
```

## Configuration

- `OTEL_EXPORTER_OTLP_ENDPOINT`: Base collector endpoint (for example `http://localhost:4318`).
- `NODE_ENV`: Controls default pretty logging behavior (`development` enables `pino-pretty`).
- `LOG_LEVEL`: Default Pino level when `level` is not passed to `createLogger`.

## Testing

```bash
# Run package tests
pnpm --filter @bastion/auth-observability test

# Run package tests with coverage
pnpm --filter @bastion/auth-observability test:coverage

# Run package type checks
pnpm --filter @bastion/auth-observability typecheck
```

## Architecture Decisions

- Logging defaults to secure redaction (`password`, `token`, `authorization`, cookies) to reduce accidental sensitive data exposure.
- Tracing initialization is dependency-injectable so tests can validate SDK wiring without external collectors.
- Request context is based on `AsyncLocalStorage` and initialized in a Fastify `onRequest` hook for per-request isolation.
- Audit logs sanitize metadata keys commonly used for secrets before writing events.
- Audit event publishing is optional and dependency-injected so services can fan out logs without coupling this package to a specific event bus implementation.

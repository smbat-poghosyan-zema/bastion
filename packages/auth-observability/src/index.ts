export const AUTH_OBSERVABILITY_VERSION = '0.0.0';

export {
  DEFAULT_LOG_REDACT_PATHS,
  createChildLogger,
  createLogger,
  isPrettyTransportEnabled,
} from './logger.js';
export type { CreateLoggerOptions } from './logger.js';

export { initTracing, resolveTraceExporterUrl } from './tracing.js';
export type { TracingConfig, TracingDependencies, TracingHandle, TracingSdk } from './tracing.js';

export { createMetrics } from './metrics.js';
export type { BastionMetrics, MetricsConfig, MetricsDependencies } from './metrics.js';

export { createRequestContext, createRequestContextPlugin } from './request-context.js';
export type { RequestContext, RequestContextValues } from './request-context.js';

export { createAuditLogger } from './audit.js';
export type {
  AuditEvent,
  AuditEventPublisher,
  AuditLogSink,
  AuditLogger,
  AuditLoggerConfig,
  AuditOutcome,
} from './audit.js';

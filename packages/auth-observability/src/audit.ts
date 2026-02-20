import type { RequestContext } from './request-context.js';
import type { Bindings } from 'pino';

const REDACTED_VALUE = '[REDACTED]';
const SENSITIVE_METADATA_KEYS = new Set(['password', 'secret', 'token', 'authorization', 'cookie']);

/** Structured audit event outcome. */
export type AuditOutcome = 'success' | 'failure';

/** Event payload accepted by the audit logger. */
export interface AuditEvent {
  action: string;
  resourceType: string;
  outcome: AuditOutcome;
  resourceId?: string;
  actorId?: string;
  tenantId?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
}

/** Logger shape required by the audit logger. */
export interface AuditLogSink {
  info(payload: Record<string, unknown>, message: string): void;
  warn(payload: Record<string, unknown>, message: string): void;
  child(bindings: Bindings): AuditLogSink;
}

/** Optional event publisher used to fan-out audit events. */
export interface AuditEventPublisher {
  publish(payload: Record<string, unknown>): void | Promise<unknown>;
}

/** Dependencies used to build an audit logger instance. */
export interface AuditLoggerConfig {
  logger: AuditLogSink;
  eventBus?: AuditEventPublisher;
  requestContext?: Pick<RequestContext, 'get'>;
  now?: () => Date;
}

/** Public audit logger API. */
export interface AuditLogger {
  log(event: AuditEvent): void;
  child(bindings: Bindings): AuditLogger;
}

/**
 * Creates a structured audit logger with context enrichment and metadata sanitization.
 *
 * @param config - Audit logger dependencies.
 * @returns Audit logger instance.
 */
export function createAuditLogger(config: AuditLoggerConfig): AuditLogger {
  const now = config.now ?? (() => new Date());
  const rootLogger = config.logger.child({ component: 'audit' });

  return {
    log(event) {
      const context = config.requestContext?.get();
      const payload = buildAuditPayload(event, context, now);

      if (event.outcome === 'failure') {
        rootLogger.warn(payload, 'audit event');
      } else {
        rootLogger.info(payload, 'audit event');
      }

      publishAuditEvent(config.eventBus, payload, rootLogger);
    },
    child(bindings) {
      return createAuditLogger({
        ...config,
        logger: rootLogger.child(bindings),
        now,
      });
    },
  };
}

function publishAuditEvent(
  eventBus: AuditEventPublisher | undefined,
  payload: Record<string, unknown>,
  logger: AuditLogSink,
): void {
  if (!eventBus) {
    return;
  }

  try {
    const published = eventBus.publish(payload);
    void Promise.resolve(published).catch((error: unknown) => {
      logEventBusPublishFailure(error, logger);
    });
  } catch (error: unknown) {
    logEventBusPublishFailure(error, logger);
  }
}

function logEventBusPublishFailure(error: unknown, logger: AuditLogSink): void {
  logger.warn(
    {
      eventType: 'audit_event_bus_publish_failure',
      reason: resolveErrorMessage(error),
    },
    'audit event bus publish failed',
  );
}

function resolveErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return 'Unknown error';
}

function buildAuditPayload(
  event: AuditEvent,
  context: ReturnType<RequestContext['get']> | undefined,
  now: () => Date,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    eventType: 'audit',
    timestamp: now().toISOString(),
    action: event.action,
    resourceType: event.resourceType,
    outcome: event.outcome,
  };

  attachOptionalField(payload, 'resourceId', event.resourceId);
  attachOptionalField(payload, 'actorId', event.actorId ?? context?.userId);
  attachOptionalField(payload, 'tenantId', event.tenantId ?? context?.tenantId);
  attachOptionalField(payload, 'reason', event.reason);
  attachOptionalField(payload, 'requestId', context?.requestId);
  attachOptionalField(payload, 'traceId', context?.traceId);
  attachOptionalField(payload, 'metadata', sanitizeMetadata(event.metadata));

  return payload;
}

function sanitizeMetadata(
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!metadata) {
    return undefined;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    sanitized[key] = SENSITIVE_METADATA_KEYS.has(key.toLowerCase()) ? REDACTED_VALUE : value;
  }

  return sanitized;
}

function attachOptionalField(payload: Record<string, unknown>, key: string, value: unknown): void {
  if (value !== undefined) {
    payload[key] = value;
  }
}

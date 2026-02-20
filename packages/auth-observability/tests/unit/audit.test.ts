import { describe, expect, it, vi } from 'vitest';

import { createAuditLogger } from '../../src/audit.js';

describe('createAuditLogger', () => {
  it('should write info logs with request context and sanitized metadata when outcome is success', () => {
    const sink = createSink();
    const publish = vi.fn();
    const auditLogger = createAuditLogger({
      logger: sink.logger,
      eventBus: { publish },
      requestContext: {
        get: () => ({
          requestId: 'req-1',
          tenantId: 'tenant-1',
          userId: 'user-1',
          traceId: 'trace-1',
        }),
      },
      now: () => new Date('2026-01-01T00:00:00.000Z'),
    });

    auditLogger.log({
      action: 'auth.login',
      resourceType: 'session',
      resourceId: 'session-1',
      outcome: 'success',
      metadata: {
        method: 'password',
        password: 'secret-value',
      },
    });

    expect(sink.infoLogs).toHaveLength(1);
    expect(sink.warnLogs).toHaveLength(0);

    const payload = sink.infoLogs[0].payload;
    expect(payload.eventType).toBe('audit');
    expect(payload.timestamp).toBe('2026-01-01T00:00:00.000Z');
    expect(payload.actorId).toBe('user-1');
    expect(payload.tenantId).toBe('tenant-1');
    expect(payload.requestId).toBe('req-1');
    expect(payload.traceId).toBe('trace-1');
    expect(toRecord(payload.metadata)).toEqual({
      method: 'password',
      password: '[REDACTED]',
    });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(payload);
  });

  it('should write warn logs when outcome is failure', () => {
    const sink = createSink();
    const auditLogger = createAuditLogger({
      logger: sink.logger,
      now: () => new Date('2026-01-01T00:00:00.000Z'),
    });

    auditLogger.log({
      action: 'auth.login',
      resourceType: 'session',
      outcome: 'failure',
      reason: 'invalid_credentials',
    });

    expect(sink.infoLogs).toHaveLength(0);
    expect(sink.warnLogs).toHaveLength(1);
    expect(sink.warnLogs[0].payload.reason).toBe('invalid_credentials');
  });

  it('should return a child audit logger when child bindings are requested', () => {
    const sink = createSink();
    const auditLogger = createAuditLogger({ logger: sink.logger });

    const child = auditLogger.child({ tenantId: 'tenant-1' });
    child.log({
      action: 'auth.logout',
      resourceType: 'session',
      outcome: 'success',
    });

    expect(sink.childBindings).toContainEqual({ component: 'audit' });
    expect(sink.childBindings).toContainEqual({ tenantId: 'tenant-1' });
    expect(sink.infoLogs).toHaveLength(1);
  });

  it('should emit a warning when event bus publish rejects', async () => {
    const sink = createSink();
    const auditLogger = createAuditLogger({
      logger: sink.logger,
      eventBus: {
        publish: vi.fn(async () => {
          throw new Error('bus unavailable');
        }),
      },
    });

    auditLogger.log({
      action: 'auth.login',
      resourceType: 'session',
      outcome: 'success',
    });
    await Promise.resolve();

    expect(sink.infoLogs).toHaveLength(1);
    expect(sink.warnLogs).toHaveLength(1);
    expect(sink.warnLogs[0].message).toBe('audit event bus publish failed');
    expect(sink.warnLogs[0].payload.reason).toBe('bus unavailable');
  });

  it('should emit a warning when event bus publish throws synchronously', () => {
    const sink = createSink();
    const auditLogger = createAuditLogger({
      logger: sink.logger,
      eventBus: {
        publish: () => {
          throw new Error('sync failure');
        },
      },
    });

    auditLogger.log({
      action: 'auth.login',
      resourceType: 'session',
      outcome: 'success',
    });

    expect(sink.infoLogs).toHaveLength(1);
    expect(sink.warnLogs).toHaveLength(1);
    expect(sink.warnLogs[0].message).toBe('audit event bus publish failed');
    expect(sink.warnLogs[0].payload.reason).toBe('sync failure');
  });
});

function createSink(): {
  logger: {
    info(payload: Record<string, unknown>, message: string): void;
    warn(payload: Record<string, unknown>, message: string): void;
    child(bindings: Record<string, unknown>): {
      info(payload: Record<string, unknown>, message: string): void;
      warn(payload: Record<string, unknown>, message: string): void;
      child(bindings: Record<string, unknown>): unknown;
    };
  };
  infoLogs: Array<{ payload: Record<string, unknown>; message: string }>;
  warnLogs: Array<{ payload: Record<string, unknown>; message: string }>;
  childBindings: Array<Record<string, unknown>>;
} {
  const infoLogs: Array<{ payload: Record<string, unknown>; message: string }> = [];
  const warnLogs: Array<{ payload: Record<string, unknown>; message: string }> = [];
  const childBindings: Array<Record<string, unknown>> = [];

  const logger = {
    info(payload: Record<string, unknown>, message: string) {
      infoLogs.push({ payload, message });
    },
    warn(payload: Record<string, unknown>, message: string) {
      warnLogs.push({ payload, message });
    },
    child(bindings: Record<string, unknown>) {
      childBindings.push(bindings);
      return logger;
    },
  };

  return {
    logger,
    infoLogs,
    warnLogs,
    childBindings,
  };
}

function toRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value;
  }

  return {};
}

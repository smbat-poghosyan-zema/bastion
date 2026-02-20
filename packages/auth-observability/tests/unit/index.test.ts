import { describe, expect, it } from 'vitest';

import {
  AUTH_OBSERVABILITY_VERSION,
  createAuditLogger,
  createLogger,
  createMetrics,
  createRequestContext,
  createRequestContextPlugin,
  initTracing,
  resolveTraceExporterUrl,
} from '../../src/index.js';

describe('package index exports', () => {
  it('should expose all primary factory functions and constants when package is imported', () => {
    expect(AUTH_OBSERVABILITY_VERSION).toBe('0.0.0');
    expect(typeof createLogger).toBe('function');
    expect(typeof initTracing).toBe('function');
    expect(typeof createMetrics).toBe('function');
    expect(typeof createRequestContext).toBe('function');
    expect(typeof createRequestContextPlugin).toBe('function');
    expect(typeof createAuditLogger).toBe('function');
    expect(typeof resolveTraceExporterUrl).toBe('function');
  });
});

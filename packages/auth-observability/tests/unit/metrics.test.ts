import { describe, expect, it, vi } from 'vitest';

import { createMetrics } from '../../src/metrics.js';

describe('createMetrics', () => {
  it('should create metric instruments and record values when helpers are called', () => {
    const add = vi.fn();
    const recordHistogram = vi.fn();
    const recordGauge = vi.fn();

    const metrics = createMetrics(
      {
        serviceName: 'bastion-auth',
        meterVersion: '1.0.0',
      },
      {
        getMeter: () => ({
          createCounter: () => ({ add }),
          createHistogram: () => ({ record: recordHistogram }),
          createGauge: () => ({ record: recordGauge }),
        }),
      },
    );

    metrics.incrementRequestCount({ method: 'POST' }, 2);
    metrics.recordRequestDuration(42, { route: '/api/v1/auth/sign-in' });
    metrics.setActiveRequests(7, { service: 'auth' });

    expect(add).toHaveBeenCalledWith(2, { method: 'POST' });
    expect(recordHistogram).toHaveBeenCalledWith(42, { route: '/api/v1/auth/sign-in' });
    expect(recordGauge).toHaveBeenCalledWith(7, { service: 'auth' });
  });

  it('should use default increment value when value is not provided', () => {
    const add = vi.fn();

    const metrics = createMetrics(
      { serviceName: 'bastion-auth' },
      {
        getMeter: () => ({
          createCounter: () => ({ add }),
          createHistogram: () => ({ record: vi.fn() }),
          createGauge: () => ({ record: vi.fn() }),
        }),
      },
    );

    metrics.incrementRequestCount();

    expect(add).toHaveBeenCalledWith(1, undefined);
  });

  it('should throw TypeError when serviceName is empty', () => {
    expect(() => createMetrics({ serviceName: '   ' })).toThrow(TypeError);
  });

  it('should initialize metrics with default OpenTelemetry meter when overrides are not provided', () => {
    const metrics = createMetrics({ serviceName: 'bastion-auth' });

    metrics.incrementRequestCount();
    metrics.recordRequestDuration(15);
    metrics.setActiveRequests(3);

    expect(metrics.requestCounter).toBeDefined();
    expect(metrics.requestDurationHistogram).toBeDefined();
    expect(metrics.activeRequestsGauge).toBeDefined();
  });
});

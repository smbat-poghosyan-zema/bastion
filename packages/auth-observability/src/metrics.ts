import { metrics } from '@opentelemetry/api';

import type { Attributes, Counter, Gauge, Histogram, Meter } from '@opentelemetry/api';

type MetricsMeter = Pick<Meter, 'createCounter' | 'createHistogram' | 'createGauge'>;

/** Options for metrics initialization. */
export interface MetricsConfig {
  serviceName: string;
  meterVersion?: string;
}

/** Dependency injection points for metrics creation. */
export interface MetricsDependencies {
  getMeter(name: string, version?: string): MetricsMeter;
}

/** Instruments and helpers returned by `createMetrics`. */
export interface BastionMetrics {
  requestCounter: Counter<Attributes>;
  requestDurationHistogram: Histogram<Attributes>;
  activeRequestsGauge: Gauge<Attributes>;
  incrementRequestCount(attributes?: Attributes, value?: number): void;
  recordRequestDuration(durationMs: number, attributes?: Attributes): void;
  setActiveRequests(value: number, attributes?: Attributes): void;
}

/**
 * Creates standard Bastion metrics instruments.
 *
 * @param config - Metrics naming configuration.
 * @param overrides - Optional dependency overrides.
 * @returns Counter, histogram, gauge, and helper methods.
 * @throws TypeError when `serviceName` is empty.
 */
export function createMetrics(
  config: MetricsConfig,
  overrides: Partial<MetricsDependencies> = {},
): BastionMetrics {
  if (config.serviceName.trim().length === 0) {
    throw new TypeError('Metrics serviceName must not be empty');
  }

  const deps = createDependencies(overrides);
  const meter = deps.getMeter(config.serviceName, config.meterVersion);

  const requestCounter = meter.createCounter('bastion_requests_total', {
    description: 'Total number of handled requests',
  });
  const requestDurationHistogram = meter.createHistogram('bastion_request_duration_ms', {
    description: 'Duration of handled requests in milliseconds',
    unit: 'ms',
  });
  const activeRequestsGauge = meter.createGauge('bastion_active_requests', {
    description: 'Current number of in-flight requests',
  });

  return {
    requestCounter,
    requestDurationHistogram,
    activeRequestsGauge,
    incrementRequestCount(attributes, value = 1) {
      requestCounter.add(value, attributes);
    },
    recordRequestDuration(durationMs, attributes) {
      requestDurationHistogram.record(durationMs, attributes);
    },
    setActiveRequests(value, attributes) {
      activeRequestsGauge.record(value, attributes);
    },
  };
}

function createDependencies(overrides: Partial<MetricsDependencies>): MetricsDependencies {
  return {
    getMeter: (name, version) => metrics.getMeter(name, version),
    ...overrides,
  };
}

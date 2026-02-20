import { afterEach, describe, expect, it, vi } from 'vitest';

import type { NodeSDKConfiguration } from '@opentelemetry/sdk-node';
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
  SEMRESATTRS_DEPLOYMENT_ENVIRONMENT,
} from '@opentelemetry/semantic-conventions';

import { initTracing, resolveTraceExporterUrl } from '../../src/tracing.js';

afterEach(() => {
  delete process.env.NODE_ENV;
});

describe('resolveTraceExporterUrl', () => {
  it('should return original value when endpoint is empty after trimming', () => {
    expect(resolveTraceExporterUrl('   ')).toBe('   ');
  });

  it('should append v1 traces path when endpoint has no path', () => {
    expect(resolveTraceExporterUrl('http://localhost:4318')).toBe(
      'http://localhost:4318/v1/traces',
    );
  });

  it('should preserve endpoint when it already contains v1 traces path', () => {
    expect(resolveTraceExporterUrl('http://localhost:4318/v1/traces')).toBe(
      'http://localhost:4318/v1/traces',
    );
  });

  it('should append traces suffix when endpoint ends with v1 path', () => {
    expect(resolveTraceExporterUrl('http://localhost:4318/v1')).toBe(
      'http://localhost:4318/v1/traces',
    );
  });

  it('should preserve custom non-v1 path when endpoint has explicit trace path', () => {
    expect(resolveTraceExporterUrl('http://localhost:4318/custom/traces')).toBe(
      'http://localhost:4318/custom/traces',
    );
  });

  it('should normalize opaque invalid endpoints when URL parsing fails', () => {
    expect(resolveTraceExporterUrl('not a valid url')).toBe('not a valid url/v1/traces');
    expect(resolveTraceExporterUrl('not a valid url/v1')).toBe('not a valid url/v1/traces');
    expect(resolveTraceExporterUrl('not a valid url/v1/traces')).toBe('not a valid url/v1/traces');
  });
});

describe('initTracing', () => {
  it('should initialize NodeSDK with configured resource attributes when valid config is provided', async () => {
    const start = vi.fn();
    const shutdown = vi.fn().mockResolvedValue(undefined);
    const exporter: NodeSDKConfiguration['traceExporter'] = {
      export(_spans, resultCallback) {
        resultCallback({ code: 0 });
      },
      shutdown,
    };

    let capturedOptions: Partial<NodeSDKConfiguration> | undefined;

    const handle = await initTracing(
      {
        serviceName: 'bastion-auth',
        serviceVersion: '1.2.3',
        environment: 'test',
        otlpEndpoint: 'http://collector:4318',
        autoInstrumentationsEnabled: true,
      },
      {
        createTraceExporter: () => exporter,
        createNodeSdk: (options) => {
          capturedOptions = options;
          return {
            start,
            shutdown,
          };
        },
        getAutoInstrumentations: () => ['instrumentation-a'],
      },
    );

    expect(start).toHaveBeenCalledOnce();
    expect(capturedOptions?.instrumentations).toEqual(['instrumentation-a']);
    expect(capturedOptions?.resource?.attributes[ATTR_SERVICE_NAME]).toBe('bastion-auth');
    expect(capturedOptions?.resource?.attributes[ATTR_SERVICE_VERSION]).toBe('1.2.3');
    expect(capturedOptions?.resource?.attributes[SEMRESATTRS_DEPLOYMENT_ENVIRONMENT]).toBe('test');

    await handle.shutdown();
    expect(shutdown).toHaveBeenCalledOnce();
  });

  it('should disable auto-instrumentation when autoInstrumentationsEnabled is false', async () => {
    const start = vi.fn();
    const shutdown = vi.fn().mockResolvedValue(undefined);
    const exporter: NodeSDKConfiguration['traceExporter'] = {
      export(_spans, resultCallback) {
        resultCallback({ code: 0 });
      },
      shutdown,
    };

    let capturedOptions: Partial<NodeSDKConfiguration> | undefined;

    await initTracing(
      {
        serviceName: 'bastion-auth',
        autoInstrumentationsEnabled: false,
      },
      {
        createTraceExporter: () => exporter,
        createNodeSdk: (options) => {
          capturedOptions = options;
          return {
            start,
            shutdown,
          };
        },
        getAutoInstrumentations: () => ['instrumentation-a'],
      },
    );

    expect(capturedOptions?.instrumentations).toEqual([]);
  });

  it('should throw TypeError when serviceName is empty', async () => {
    await expect(initTracing({ serviceName: '   ' })).rejects.toThrow(TypeError);
  });

  it('should initialize and shutdown tracing when default dependencies are used', async () => {
    const handle = await initTracing({
      serviceName: 'bastion-auth',
      otlpEndpoint: 'http://localhost:4318',
      otlpHeaders: {
        authorization: 'test-token',
      },
      autoInstrumentationsEnabled: false,
    });

    await expect(handle.shutdown()).resolves.toBeUndefined();
  });

  it('should use default auto-instrumentations when dependency override does not provide them', async () => {
    const start = vi.fn();
    const shutdown = vi.fn().mockResolvedValue(undefined);
    const exporter: NodeSDKConfiguration['traceExporter'] = {
      export(_spans, resultCallback) {
        resultCallback({ code: 0 });
      },
      shutdown,
    };
    let capturedOptions: Partial<NodeSDKConfiguration> | undefined;

    await initTracing(
      {
        serviceName: 'bastion-auth',
      },
      {
        createTraceExporter: () => exporter,
        createNodeSdk: (options) => {
          capturedOptions = options;
          return { start, shutdown };
        },
      },
    );

    expect(Array.isArray(capturedOptions?.instrumentations)).toBe(true);
    expect((capturedOptions?.instrumentations ?? []).length).toBeGreaterThan(0);
  });

  it('should use NODE_ENV fallback when environment is not provided', async () => {
    process.env.NODE_ENV = 'staging';

    const start = vi.fn();
    const shutdown = vi.fn().mockResolvedValue(undefined);
    const exporter: NodeSDKConfiguration['traceExporter'] = {
      export(_spans, resultCallback) {
        resultCallback({ code: 0 });
      },
      shutdown,
    };
    let capturedOptions: Partial<NodeSDKConfiguration> | undefined;

    await initTracing(
      {
        serviceName: 'bastion-auth',
      },
      {
        createTraceExporter: () => exporter,
        createNodeSdk: (options) => {
          capturedOptions = options;
          return { start, shutdown };
        },
      },
    );

    expect(capturedOptions?.resource?.attributes[SEMRESATTRS_DEPLOYMENT_ENVIRONMENT]).toBe(
      'staging',
    );
  });
});

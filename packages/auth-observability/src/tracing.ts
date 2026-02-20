import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
  SEMRESATTRS_DEPLOYMENT_ENVIRONMENT,
} from '@opentelemetry/semantic-conventions';

import type { NodeSDKConfiguration } from '@opentelemetry/sdk-node';

type NodeSdkOptions = Partial<NodeSDKConfiguration>;
type TraceExporterOptions = ConstructorParameters<typeof OTLPTraceExporter>[0];

/** Minimal SDK interface needed by this package. */
export interface TracingSdk {
  start(): void | Promise<void>;
  shutdown(): Promise<void>;
}

/** Runtime configuration for OpenTelemetry tracing. */
export interface TracingConfig {
  serviceName: string;
  serviceVersion?: string;
  environment?: string;
  otlpEndpoint?: string;
  otlpHeaders?: Record<string, string>;
  autoInstrumentationsEnabled?: boolean;
}

/** Handle returned after tracing initialization. */
export interface TracingHandle {
  sdk: TracingSdk;
  shutdown(): Promise<void>;
}

/** Injectable dependencies for testing and composition. */
export interface TracingDependencies {
  createNodeSdk(options: NodeSdkOptions): TracingSdk;
  createTraceExporter(options?: TraceExporterOptions): NodeSDKConfiguration['traceExporter'];
  getAutoInstrumentations(): NodeSDKConfiguration['instrumentations'];
}

/**
 * Normalizes OTLP collector endpoint to a trace endpoint when needed.
 *
 * @param endpoint - Collector endpoint or trace endpoint.
 * @returns A URL that points to `/v1/traces` when possible.
 */
export function resolveTraceExporterUrl(endpoint: string): string {
  if (endpoint.trim().length === 0) {
    return endpoint;
  }

  try {
    const parsed = new URL(endpoint);
    parsed.pathname = normalizeTracePath(parsed.pathname);
    return parsed.toString();
  } catch {
    return normalizeOpaqueEndpoint(endpoint);
  }
}

/**
 * Starts OpenTelemetry tracing with OTLP HTTP exporter and Node auto-instrumentation.
 *
 * @param config - Tracing runtime configuration.
 * @param overrides - Optional dependency overrides for tests.
 * @returns Tracing handle with shutdown lifecycle method.
 * @throws TypeError when `serviceName` is empty.
 */
export async function initTracing(
  config: TracingConfig,
  overrides: Partial<TracingDependencies> = {},
): Promise<TracingHandle> {
  if (config.serviceName.trim().length === 0) {
    throw new TypeError('Tracing serviceName must not be empty');
  }

  const deps = createDependencies(overrides);
  const sdkOptions = buildNodeSdkOptions(config, deps);
  const sdk = deps.createNodeSdk(sdkOptions);

  await Promise.resolve(sdk.start());

  return {
    sdk,
    shutdown: () => sdk.shutdown(),
  };
}

function buildNodeSdkOptions(config: TracingConfig, deps: TracingDependencies): NodeSdkOptions {
  const exporterOptions = buildTraceExporterOptions(config.otlpEndpoint, config.otlpHeaders);
  const traceExporter = deps.createTraceExporter(exporterOptions);
  const environment = config.environment ?? process.env.NODE_ENV ?? 'development';

  return {
    serviceName: config.serviceName,
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: config.serviceName,
      [ATTR_SERVICE_VERSION]: config.serviceVersion ?? '0.0.0',
      [SEMRESATTRS_DEPLOYMENT_ENVIRONMENT]: environment,
    }),
    traceExporter,
    instrumentations:
      config.autoInstrumentationsEnabled === false ? [] : deps.getAutoInstrumentations(),
  };
}

function buildTraceExporterOptions(
  endpoint: string | undefined,
  headers: Record<string, string> | undefined,
): TraceExporterOptions {
  const options: NonNullable<TraceExporterOptions> = {};

  if (endpoint) {
    options.url = resolveTraceExporterUrl(endpoint);
  }

  if (headers && Object.keys(headers).length > 0) {
    options.headers = headers;
  }

  return options;
}

function createDependencies(overrides: Partial<TracingDependencies>): TracingDependencies {
  return {
    createNodeSdk: (options) => new NodeSDK(options),
    createTraceExporter: (options) => new OTLPTraceExporter(options),
    getAutoInstrumentations: () => getNodeAutoInstrumentations(),
    ...overrides,
  };
}

function normalizeTracePath(pathname: string): string {
  if (pathname === '' || pathname === '/') {
    return '/v1/traces';
  }

  if (pathname.endsWith('/v1/traces')) {
    return pathname;
  }

  if (pathname.endsWith('/v1')) {
    return `${pathname}/traces`;
  }

  return pathname;
}

function normalizeOpaqueEndpoint(endpoint: string): string {
  if (endpoint.endsWith('/v1/traces')) {
    return endpoint;
  }

  if (endpoint.endsWith('/v1')) {
    return `${endpoint}/traces`;
  }

  return `${endpoint.replace(/\/$/, '')}/v1/traces`;
}

import { AsyncLocalStorage } from 'node:async_hooks';

import type { FastifyPluginAsync, FastifyRequest } from 'fastify';

/** Structured request context values shared within a single request lifecycle. */
export interface RequestContextValues {
  requestId: string;
  tenantId?: string;
  userId?: string;
  traceId?: string;
  ipAddress?: string;
}

/** Request-scoped context API. */
export interface RequestContext {
  run<T>(values: RequestContextValues, callback: () => T): T;
  enter(values: RequestContextValues): void;
  get(): RequestContextValues | undefined;
  set(values: Partial<RequestContextValues>): void;
}

/**
 * Creates AsyncLocalStorage-backed request context accessors.
 *
 * @returns Request context manager.
 */
export function createRequestContext(): RequestContext {
  const storage = new AsyncLocalStorage<RequestContextValues>();

  return {
    run(values, callback) {
      return storage.run(values, callback);
    },
    enter(values) {
      storage.enterWith(values);
    },
    get() {
      return storage.getStore();
    },
    set(values) {
      const current = storage.getStore();
      if (!current) {
        return;
      }

      Object.assign(current, values);
    },
  };
}

/**
 * Creates a Fastify plugin that initializes per-request context values.
 *
 * @param requestContext - Context manager created by `createRequestContext`.
 * @returns Fastify plugin.
 */
export function createRequestContextPlugin(requestContext: RequestContext): FastifyPluginAsync {
  const plugin: FastifyPluginAsync = async (fastify) => {
    fastify.decorateRequest('requestContext', null);
    fastify.decorateRequest('requestContextValues', null);

    fastify.addHook('onRequest', (request, _reply, done) => {
      const initial = buildInitialRequestContext(request);
      request.requestContextValues = initial;
      request.requestContext = requestContext;
      done();
    });

    fastify.addHook('preHandler', (request, _reply, done) => {
      const values = request.requestContextValues;
      if (values) {
        requestContext.enter(values);
      }

      done();
    });
  };

  Object.defineProperty(plugin, Symbol.for('skip-override'), {
    value: true,
  });

  return plugin;
}

function buildInitialRequestContext(request: FastifyRequest): RequestContextValues {
  const context: RequestContextValues = {
    requestId: readHeader(request.headers['x-request-id']) ?? request.id,
    ipAddress: request.ip,
  };
  const tenantId = readHeader(request.headers['x-tenant-id']);
  const traceId = parseTraceId(readHeader(request.headers.traceparent));

  if (tenantId) {
    context.tenantId = tenantId;
  }

  if (traceId) {
    context.traceId = traceId;
  }

  return context;
}

function parseTraceId(traceparent: string | undefined): string | undefined {
  if (!traceparent) {
    return undefined;
  }

  const parts = traceparent.split('-');
  const traceId = parts[1];
  if (parts.length !== 4 || !traceId || traceId.length === 0) {
    return undefined;
  }

  return traceId;
}

function readHeader(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value) && value.length > 0) {
    return value[0];
  }

  return undefined;
}

declare module 'fastify' {
  interface FastifyRequest {
    requestContext: RequestContext | null;
    requestContextValues: RequestContextValues | null;
  }
}

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

/** Request log payload emitted at request start. */
export interface RequestStartLog {
  readonly requestId: string;
  readonly method: string;
  readonly path: string;
  readonly ip: string;
  readonly tenantId?: string;
}

/** Request log payload emitted when response finishes. */
export interface RequestEndLog {
  readonly requestId: string;
  readonly method: string;
  readonly path: string;
  readonly statusCode: number;
  readonly durationMs: number;
  readonly tenantId?: string;
}

/**
 * Registers request start/end logging hooks.
 *
 * @param fastify - Fastify application instance.
 */
export function registerRequestLogger(fastify: FastifyInstance): void {
  fastify.addHook('onRequest', (request, _reply, done) => {
    request.log.info(buildRequestStartLog(request), 'Incoming request.');
    done();
  });

  fastify.addHook('onResponse', (request, reply, done) => {
    request.log.info(buildRequestEndLog(request, reply), 'Request completed.');
    done();
  });
}

/**
 * Builds the structured payload for incoming request logs.
 *
 * @param request - Fastify request.
 * @returns Request start log payload.
 */
export function buildRequestStartLog(request: FastifyRequest): RequestStartLog {
  return {
    requestId: request.id,
    method: request.method,
    path: request.url,
    ip: request.ip,
    ...(request.tenantId !== null ? { tenantId: request.tenantId } : {}),
  };
}

/**
 * Builds the structured payload for completed request logs.
 *
 * @param request - Fastify request.
 * @param reply - Fastify reply.
 * @returns Request end log payload.
 */
export function buildRequestEndLog(request: FastifyRequest, reply: FastifyReply): RequestEndLog {
  return {
    requestId: request.id,
    method: request.method,
    path: request.url,
    statusCode: reply.statusCode,
    durationMs: Math.max(
      0,
      Math.round(typeof reply.elapsedTime === 'number' ? reply.elapsedTime : 0),
    ),
    ...(request.tenantId !== null ? { tenantId: request.tenantId } : {}),
  };
}

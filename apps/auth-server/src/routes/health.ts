import type { FastifyPluginAsync } from 'fastify';

/** Result payload for each readiness check component. */
export interface ReadinessComponentResult {
  readonly name: string;
  readonly status: 'ok' | 'failed';
  readonly critical: boolean;
}

/**
 * Registers liveness and readiness endpoints.
 *
 * @param fastify - Fastify application instance.
 */
export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  }));

  fastify.get('/health/ready', async (request, reply) => {
    const checks = fastify.readinessChecks;
    const components = await Promise.all(checks.map(async (check) => runCheck(check)));

    const hasCriticalFailure = components.some(
      (component) => component.critical && component.status === 'failed',
    );

    const statusCode = hasCriticalFailure ? 503 : 200;
    reply.code(statusCode);

    request.log.info(
      {
        statusCode,
        hasCriticalFailure,
      },
      'Readiness endpoint evaluated.',
    );

    return {
      status: hasCriticalFailure ? 'not-ready' : 'ready',
      timestamp: new Date().toISOString(),
      components,
    };
  });
};

async function runCheck(check: {
  name: string;
  critical?: boolean;
  check: () => Promise<void>;
}): Promise<ReadinessComponentResult> {
  try {
    await check.check();
    return {
      name: check.name,
      status: 'ok',
      critical: check.critical ?? true,
    };
  } catch {
    return {
      name: check.name,
      status: 'failed',
      critical: check.critical ?? true,
    };
  }
}

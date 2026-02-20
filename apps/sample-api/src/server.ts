import { bastionAuthPlugin } from '@bastion/auth-sdk/fastify';
import cors from '@fastify/cors';
import Fastify from 'fastify';

import { loadSampleApiConfig } from './config/env.js';
import { meRoutes } from './routes/me.js';
import { notesRoutes } from './routes/notes.js';

import type { FastifyPluginAsync } from 'fastify';

/**
 * Creates and configures the sample API Fastify instance.
 *
 * @param config - Optional configuration override (useful for testing)
 * @returns Configured Fastify instance
 */
export async function buildApp(config?: {
  port?: number;
  jwksUrl?: string;
  jwtIssuer?: string;
  jwtAudience?: string;
  corsOrigin?: string;
  skipAuth?: boolean;
}) {
  const envConfig = config?.jwtIssuer
    ? {
        port: config.port ?? 4000,
        authServerUrl: 'http://localhost:3000',
        jwksUrl: config.jwksUrl ?? 'http://localhost:3000/.well-known/jwks.json',
        jwtIssuer: config.jwtIssuer,
        jwtAudience: config.jwtAudience ?? 'bastion-api',
      }
    : loadSampleApiConfig();

  const app = Fastify({ logger: false });

  await app.register(cors, { origin: config?.corsOrigin ?? 'http://localhost:5174' });

  if (!config?.skipAuth) {
    // SAFETY: BastionFastifyPlugin uses a minimal FastifyInstance interface for portability.
    // The real Fastify instance satisfies that interface at runtime.
    const plugin = bastionAuthPlugin({
      jwksUrl: envConfig.jwksUrl,
      issuer: envConfig.jwtIssuer,
      audience: envConfig.jwtAudience,
    }) as unknown as FastifyPluginAsync;
    await app.register(plugin);
  }

  await app.register(meRoutes);
  await app.register(notesRoutes);

  return { app, config: envConfig };
}

/* istanbul ignore next -- @preserve */
async function start() {
  const { app, config: envConfig } = await buildApp();
  await app.listen({ port: envConfig.port, host: '0.0.0.0' });
}

/* istanbul ignore next -- @preserve */
start().catch((error: unknown) => {
  process.stderr.write(`Failed to start sample-api: ${String(error)}\n`);
  process.exit(1);
});

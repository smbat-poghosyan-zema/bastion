import { createSessionStore } from '@bastion/auth-core';

import type { SessionStore, SessionStoreConfig } from '@bastion/auth-core';
import type { FastifyPluginAsync } from 'fastify';

/** Options controlling session store registration behavior. */
export interface SessionPluginOptions {
  readonly sessionStoreFactory?: (config: SessionStoreConfig) => SessionStore;
}

/**
 * Registers session store and extracts session cookie into `request.sessionId`.
 *
 * @param fastify - Fastify application instance.
 * @param options - Plugin options.
 */
export const sessionPlugin: FastifyPluginAsync<SessionPluginOptions> = async (fastify, options) => {
  if (!fastify.hasRequestDecorator('sessionId')) {
    fastify.decorateRequest('sessionId', null);
  }

  if (!fastify.hasDecorator('sessionStore')) {
    fastify.decorate('sessionStore', null);
  }

  fastify.addHook('onRequest', (request, _reply, done) => {
    request.sessionId = readSessionCookie(
      request.headers.cookie,
      fastify.config.session.cookieName,
    );
    done();
  });

  if (fastify.valkey === null) {
    return;
  }

  const sessionStoreFactory = options.sessionStoreFactory ?? createSessionStore;
  const store = sessionStoreFactory({
    redis: fastify.valkey,
    keyPrefix: `${fastify.config.valkey.keyPrefix}session:`,
    defaultTtlSeconds: fastify.config.session.ttlSeconds,
  });

  fastify.sessionStore = store;
};

/**
 * Reads a single cookie value from a raw Cookie header.
 *
 * @param cookieHeader - Raw request cookie header value.
 * @param cookieName - Cookie name to read.
 * @returns Cookie value, otherwise null.
 */
export function readSessionCookie(
  cookieHeader: string | undefined,
  cookieName: string,
): string | null {
  if (!cookieHeader) {
    return null;
  }

  const cookiePairs = cookieHeader.split(';');
  for (const cookiePair of cookiePairs) {
    const [name, ...valueParts] = cookiePair.trim().split('=');
    if (name === cookieName && valueParts.length > 0) {
      return decodeURIComponent(valueParts.join('='));
    }
  }

  return null;
}

Object.defineProperty(sessionPlugin, Symbol.for('skip-override'), {
  value: true,
});

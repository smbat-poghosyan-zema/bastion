import type { AppConfig } from '../../src/config/index.js';

/**
 * Returns a deterministic config object for tests.
 *
 * @returns Test configuration.
 */
export function createTestConfig(): AppConfig {
  return {
    database: {
      url: 'postgresql://bastion:bastion@localhost:5432/bastion',
      poolMin: 2,
      poolMax: 10,
    },
    valkey: {
      url: 'redis://localhost:6379',
      keyPrefix: 'bastion:',
    },
    openfga: {
      apiUrl: 'http://localhost:8080',
      storeId: '01HTESTSTORE0000000000000',
    },
    token: {
      signingAlgorithm: 'ES256',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604800,
      issuer: 'https://auth.example.com',
    },
    server: {
      port: 3000,
      host: '127.0.0.1',
      nodeEnv: 'test',
      logLevel: 'debug',
      corsOrigins: ['http://localhost:3000'],
    },
    observability: {
      otlpEndpoint: 'http://localhost:4318',
      serviceName: 'bastion-auth-test',
    },
    session: {
      cookieName: 'bastion_sid',
      ttlSeconds: 86400,
    },
    rateLimit: {
      globalMax: 100,
      globalWindow: '1 minute',
    },
    socialAuth: {
      enabled: false,
      callbackUrl: 'http://localhost:3000/api/v1/auth/social/callback',
      uiRedirectUrl: 'http://localhost:5173/auth/social/complete',
      google: {
        clientId: 'test-google-client-id',
        clientSecret: 'test-google-secret',
      },
    },
  };
}

/**
 * Returns a complete env map compatible with `loadConfig`.
 *
 * @returns Env variable map.
 */
export function createTestEnv(): Record<string, string> {
  return {
    DATABASE_URL: 'postgresql://bastion:bastion@localhost:5432/bastion',
    DATABASE_POOL_MIN: '2',
    DATABASE_POOL_MAX: '10',
    VALKEY_URL: 'redis://localhost:6379',
    VALKEY_KEY_PREFIX: 'bastion:',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-secret',
    OPENFGA_API_URL: 'http://localhost:8080',
    OPENFGA_STORE_ID: '01HTESTSTORE0000000000000',
    JWT_SIGNING_ALGORITHM: 'ES256',
    JWT_ACCESS_TOKEN_TTL: '900',
    JWT_REFRESH_TOKEN_TTL: '604800',
    JWT_ISSUER: 'https://auth.example.com',
    PORT: '3000',
    HOST: '127.0.0.1',
    NODE_ENV: 'test',
    LOG_LEVEL: 'debug',
    CORS_ORIGINS: 'http://localhost:3000',
    OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318',
    OTEL_SERVICE_NAME: 'bastion-auth-test',
  };
}

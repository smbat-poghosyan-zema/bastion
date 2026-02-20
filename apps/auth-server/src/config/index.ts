import { z } from 'zod';

const REQUIRED_STRING = z.string().trim().min(1);
const INTEGER_STRING = z.coerce.number().int();
const POSITIVE_INTEGER_STRING = INTEGER_STRING.positive();
const NODE_ENV_VALUES = ['development', 'test', 'production'] as const;
const LOG_LEVEL_VALUES = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;

const rawEnvSchema = z
  .object({
    DATABASE_URL: REQUIRED_STRING,
    DATABASE_POOL_MIN: POSITIVE_INTEGER_STRING.default(2),
    DATABASE_POOL_MAX: POSITIVE_INTEGER_STRING.default(10),
    VALKEY_URL: REQUIRED_STRING,
    VALKEY_KEY_PREFIX: REQUIRED_STRING.default('bastion:'),
    GOOGLE_CLIENT_ID: z.string().trim().min(1).default(''),
    GOOGLE_CLIENT_SECRET: z.string().trim().min(1).default(''),
    OPENFGA_API_URL: REQUIRED_STRING,
    OPENFGA_STORE_ID: REQUIRED_STRING,
    JWT_SIGNING_ALGORITHM: z.enum(['ES256']).default('ES256'),
    JWT_ACCESS_TOKEN_TTL: POSITIVE_INTEGER_STRING.default(900),
    JWT_REFRESH_TOKEN_TTL: POSITIVE_INTEGER_STRING.default(604800),
    JWT_ISSUER: REQUIRED_STRING,
    PORT: POSITIVE_INTEGER_STRING.default(3000),
    HOST: REQUIRED_STRING.default('0.0.0.0'),
    NODE_ENV: z.enum(NODE_ENV_VALUES).default('development'),
    LOG_LEVEL: z.enum(LOG_LEVEL_VALUES).default('info'),
    CORS_ORIGINS: REQUIRED_STRING,
    OTEL_EXPORTER_OTLP_ENDPOINT: REQUIRED_STRING,
    OTEL_SERVICE_NAME: REQUIRED_STRING.default('bastion-auth'),
    SOCIAL_AUTH_CALLBACK_URL: REQUIRED_STRING.default('http://localhost:3000/api/v1/auth/social/callback'),
    SOCIAL_AUTH_UI_REDIRECT_URL: REQUIRED_STRING.default('http://localhost:5173/auth/social/complete'),
    SOCIAL_AUTH_ENABLED: z.coerce.boolean().default(true),
  })
  .superRefine((value, context) => {
    if (value.DATABASE_POOL_MAX < value.DATABASE_POOL_MIN) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_POOL_MAX'],
        message: 'must be greater than or equal to DATABASE_POOL_MIN.',
      });
    }

    if (value.SOCIAL_AUTH_ENABLED) {
      if (value.GOOGLE_CLIENT_ID === '') {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['GOOGLE_CLIENT_ID'],
          message: 'must be non-empty when SOCIAL_AUTH_ENABLED is true.',
        });
      }
      if (value.GOOGLE_CLIENT_SECRET === '') {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['GOOGLE_CLIENT_SECRET'],
          message: 'must be non-empty when SOCIAL_AUTH_ENABLED is true.',
        });
      }
    }
  });

/** Fully validated auth-server runtime configuration. */
export interface AppConfig {
  readonly database: {
    readonly url: string;
    readonly poolMin: number;
    readonly poolMax: number;
  };
  readonly valkey: {
    readonly url: string;
    readonly keyPrefix: string;
  };
  readonly openfga: {
    readonly apiUrl: string;
    readonly storeId: string;
  };
  readonly token: {
    readonly signingAlgorithm: 'ES256';
    readonly accessTokenTtlSeconds: number;
    readonly refreshTokenTtlSeconds: number;
    readonly issuer: string;
  };
  readonly server: {
    readonly port: number;
    readonly host: string;
    readonly nodeEnv: (typeof NODE_ENV_VALUES)[number];
    readonly logLevel: (typeof LOG_LEVEL_VALUES)[number];
    readonly corsOrigins: ReadonlyArray<string>;
  };
  readonly observability: {
    readonly otlpEndpoint: string;
    readonly serviceName: string;
  };
  readonly session: {
    readonly cookieName: string;
    readonly ttlSeconds: number;
  };
  readonly rateLimit: {
    readonly globalMax: number;
    readonly globalWindow: string;
  };
  readonly socialAuth: {
    readonly enabled: boolean;
    readonly callbackUrl: string;
    readonly uiRedirectUrl: string;
    readonly google: {
      readonly clientId: string;
      readonly clientSecret: string;
    };
  };
}

/** Error thrown when environment variables are missing or invalid. */
export class ConfigValidationError extends Error {
  constructor(public readonly issues: ReadonlyArray<string>) {
    super('Invalid environment configuration.');
    this.name = 'ConfigValidationError';
  }
}

/** Options controlling how config parsing errors are handled. */
export interface LoadConfigOptions {
  readonly exitOnError?: boolean;
  readonly onError?: (message: string) => void;
}

/**
 * Parses and validates environment variables.
 *
 * @param env - Environment map to validate.
 * @returns Parsed application configuration.
 * @throws {ConfigValidationError} When any environment variable is missing/invalid.
 */
export function parseConfig(env: Record<string, string | undefined>): AppConfig {
  const parsed = rawEnvSchema.safeParse(env);

  if (!parsed.success) {
    throw new ConfigValidationError(formatValidationIssues(parsed.error));
  }

  return toAppConfig(parsed.data);
}

/**
 * Loads validated runtime config and optionally terminates the process on failure.
 *
 * @param env - Environment map to validate. Defaults to `process.env`.
 * @param options - Error handling options.
 * @returns Parsed application configuration.
 * @throws {ConfigValidationError} When `exitOnError` is disabled and validation fails.
 */
export function loadConfig(
  env: Record<string, string | undefined> = process.env,
  options: LoadConfigOptions = {},
): AppConfig {
  try {
    return parseConfig(env);
  } catch (error: unknown) {
    const exitOnError = options.exitOnError ?? true;
    if (!(error instanceof ConfigValidationError) || !exitOnError) {
      throw error;
    }

    const writer =
      options.onError ??
      ((message: string) => {
        process.stderr.write(`${message}\n`);
      });

    writer('Environment validation failed:');
    for (const issue of error.issues) {
      writer(`- ${issue}`);
    }

    process.exit(1);
  }
}

function toAppConfig(raw: z.infer<typeof rawEnvSchema>): AppConfig {
  const corsOrigins = splitCsv(raw.CORS_ORIGINS);
  const sessionTtlSeconds = raw.JWT_REFRESH_TOKEN_TTL;

  return {
    database: {
      url: raw.DATABASE_URL,
      poolMin: raw.DATABASE_POOL_MIN,
      poolMax: raw.DATABASE_POOL_MAX,
    },
    valkey: {
      url: raw.VALKEY_URL,
      keyPrefix: raw.VALKEY_KEY_PREFIX,
    },
    openfga: {
      apiUrl: raw.OPENFGA_API_URL,
      storeId: raw.OPENFGA_STORE_ID,
    },
    token: {
      signingAlgorithm: raw.JWT_SIGNING_ALGORITHM,
      accessTokenTtlSeconds: raw.JWT_ACCESS_TOKEN_TTL,
      refreshTokenTtlSeconds: raw.JWT_REFRESH_TOKEN_TTL,
      issuer: raw.JWT_ISSUER,
    },
    server: {
      port: raw.PORT,
      host: raw.HOST,
      nodeEnv: raw.NODE_ENV,
      logLevel: raw.LOG_LEVEL,
      corsOrigins,
    },
    observability: {
      otlpEndpoint: raw.OTEL_EXPORTER_OTLP_ENDPOINT,
      serviceName: raw.OTEL_SERVICE_NAME,
    },
    session: {
      cookieName: 'bastion_sid',
      ttlSeconds: sessionTtlSeconds,
    },
    rateLimit: {
      globalMax: 100,
      globalWindow: '1 minute',
    },
    socialAuth: {
      enabled: raw.SOCIAL_AUTH_ENABLED,
      callbackUrl: raw.SOCIAL_AUTH_CALLBACK_URL,
      uiRedirectUrl: raw.SOCIAL_AUTH_UI_REDIRECT_URL,
      google: {
        clientId: raw.GOOGLE_CLIENT_ID,
        clientSecret: raw.GOOGLE_CLIENT_SECRET,
      },
    },
  };
}

function splitCsv(raw: string): ReadonlyArray<string> {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function formatValidationIssues(error: z.ZodError<Record<string, unknown>>): ReadonlyArray<string> {
  return error.issues.map((issue) => {
    const key = issue.path.length > 0 ? String(issue.path[0]) : 'environment';
    return `${key}: ${issue.message}`;
  });
}

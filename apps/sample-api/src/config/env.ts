import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  AUTH_SERVER_URL: z.string().trim().min(1).default('http://localhost:3000'),
  JWKS_URL: z.string().trim().min(1).default('http://localhost:3000/.well-known/jwks.json'),
  JWT_ISSUER: z.string().trim().min(1),
  JWT_AUDIENCE: z.string().trim().min(1).default('bastion-api'),
});

/** Validated sample-api environment configuration. */
export interface SampleApiConfig {
  readonly port: number;
  readonly authServerUrl: string;
  readonly jwksUrl: string;
  readonly jwtIssuer: string;
  readonly jwtAudience: string;
}

/**
 * Parses and validates environment variables for the sample API.
 *
 * @param env - Environment map to validate
 * @returns Validated configuration
 * @throws {z.ZodError} When environment variables are missing or invalid
 */
export function loadSampleApiConfig(
  env: Record<string, string | undefined> = process.env,
): SampleApiConfig {
  const parsed = envSchema.parse(env);

  return {
    port: parsed.PORT,
    authServerUrl: parsed.AUTH_SERVER_URL,
    jwksUrl: parsed.JWKS_URL,
    jwtIssuer: parsed.JWT_ISSUER,
    jwtAudience: parsed.JWT_AUDIENCE,
  };
}

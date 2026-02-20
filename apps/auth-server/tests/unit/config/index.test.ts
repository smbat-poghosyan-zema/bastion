import { describe, expect, it, vi } from 'vitest';

import { ConfigValidationError, loadConfig, parseConfig } from '../../../src/config/index.js';
import { createTestEnv } from '../../helpers/config.js';

describe('config', () => {
  it('should return grouped config when environment variables are valid', () => {
    const env = createTestEnv();
    env.CORS_ORIGINS = 'http://localhost:3000,https://admin.example.com';

    const config = parseConfig(env);

    expect(config.database.url).toContain('postgresql://');
    expect(config.server.corsOrigins).toEqual([
      'http://localhost:3000',
      'https://admin.example.com',
    ]);
    expect(config.token.signingAlgorithm).toBe('ES256');
  });

  it('should throw ConfigValidationError with all invalid keys when parsing fails', () => {
    const env = createTestEnv();
    delete env.DATABASE_URL;
    env.DATABASE_POOL_MIN = '10';
    env.DATABASE_POOL_MAX = '2';
    delete env.OPENFGA_STORE_ID;

    const execute = () => parseConfig(env);

    expect(execute).toThrow(ConfigValidationError);

    try {
      execute();
      throw new Error('expected parseConfig to throw');
    } catch (error: unknown) {
      if (!(error instanceof ConfigValidationError)) {
        throw error;
      }

      expect(error.issues.length).toBeGreaterThanOrEqual(2);
      expect(error.issues.some((issue) => issue.startsWith('DATABASE_URL:'))).toBe(true);
      expect(error.issues.some((issue) => issue.startsWith('OPENFGA_STORE_ID:'))).toBe(true);
    }
  });

  it('should print all validation issues and exit when loadConfig runs in strict mode', () => {
    const env = createTestEnv();
    // Remove required env vars to trigger validation failure
    delete env.OPENFGA_API_URL;
    delete env.JWT_ISSUER;

    const onError = vi.fn();
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: number) => {
      throw new Error(`exit-${code ?? 0}`);
    });

    expect(() => loadConfig(env, { onError, exitOnError: true })).toThrow('exit-1');

    expect(onError).toHaveBeenCalled();
    const messages = onError.mock.calls.map(([message]) => String(message));
    expect(messages[0]).toContain('Environment validation failed:');
    expect(messages.some((message) => message.includes('OPENFGA_API_URL:'))).toBe(true);
    expect(messages.some((message) => message.includes('JWT_ISSUER:'))).toBe(true);

    exitSpy.mockRestore();
  });

  it('should throw without exiting when strict mode is disabled', () => {
    const env = createTestEnv();
    delete env.JWT_ISSUER;

    expect(() =>
      loadConfig(env, {
        exitOnError: false,
      }),
    ).toThrow(ConfigValidationError);
  });

  it('should validate database pool boundaries when all required values exist', () => {
    const env = createTestEnv();
    env.DATABASE_POOL_MIN = '11';
    env.DATABASE_POOL_MAX = '10';

    expect(() => parseConfig(env)).toThrow(ConfigValidationError);
  });

  it('should write validation output to stderr when no error writer is provided', () => {
    const env = createTestEnv();
    delete env.OPENFGA_API_URL;

    const stderrSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: number) => {
      throw new Error(`exit-${code ?? 0}`);
    });

    expect(() => loadConfig(env)).toThrow('exit-1');
    expect(stderrSpy).toHaveBeenCalled();

    stderrSpy.mockRestore();
    exitSpy.mockRestore();
  });

  it('should fail when SOCIAL_AUTH_ENABLED is true and GOOGLE_CLIENT_ID is empty', () => {
    // Arrange
    const env = createTestEnv();
    env.SOCIAL_AUTH_ENABLED = 'true';
    env.GOOGLE_CLIENT_ID = '';

    // Act / Assert
    expect(() => parseConfig(env)).toThrow(ConfigValidationError);

    try {
      parseConfig(env);
      throw new Error('expected parseConfig to throw');
    } catch (error: unknown) {
      if (!(error instanceof ConfigValidationError)) {
        throw error;
      }
      expect(error.issues.some((issue) => issue.startsWith('GOOGLE_CLIENT_ID:'))).toBe(true);
    }
  });

  it('should pass when Google credentials are provided and social auth is enabled', () => {
    // Arrange — Google credentials are required only when SOCIAL_AUTH_ENABLED is true
    // (the default). The createTestEnv() fixture includes valid Google credentials.
    const env = createTestEnv();
    // SOCIAL_AUTH_ENABLED defaults to true; GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET
    // are set in createTestEnv() so all conditions are satisfied.

    // Act
    const config = parseConfig(env);

    // Assert
    expect(config.socialAuth.enabled).toBe(true);
    expect(config.socialAuth.google.clientId).toBe('test-google-client-id');
    expect(config.socialAuth.google.clientSecret).toBe('test-google-secret');
  });
});

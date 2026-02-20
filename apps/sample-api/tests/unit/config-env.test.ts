import { describe, it, expect } from 'vitest';

import { loadSampleApiConfig } from '../../src/config/env.js';

describe('loadSampleApiConfig', () => {
  const validEnv = {
    PORT: '4000',
    AUTH_SERVER_URL: 'http://localhost:3000',
    JWKS_URL: 'http://localhost:3000/.well-known/jwks.json',
    JWT_ISSUER: 'https://auth.example.com',
    JWT_AUDIENCE: 'bastion-api',
  };

  it('should return valid config when all env vars are provided', () => {
    const config = loadSampleApiConfig(validEnv);

    expect(config.port).toBe(4000);
    expect(config.authServerUrl).toBe('http://localhost:3000');
    expect(config.jwksUrl).toBe('http://localhost:3000/.well-known/jwks.json');
    expect(config.jwtIssuer).toBe('https://auth.example.com');
    expect(config.jwtAudience).toBe('bastion-api');
  });

  it('should use default values when optional env vars are missing', () => {
    const config = loadSampleApiConfig({ JWT_ISSUER: 'https://auth.example.com' });

    expect(config.port).toBe(4000);
    expect(config.authServerUrl).toBe('http://localhost:3000');
    expect(config.jwksUrl).toBe('http://localhost:3000/.well-known/jwks.json');
    expect(config.jwtAudience).toBe('bastion-api');
  });

  it('should throw when JWT_ISSUER is missing', () => {
    expect(() => loadSampleApiConfig({})).toThrow();
  });

  it('should throw when JWT_ISSUER is empty', () => {
    expect(() => loadSampleApiConfig({ JWT_ISSUER: '' })).toThrow();
  });

  it('should coerce PORT to a number', () => {
    const config = loadSampleApiConfig({ ...validEnv, PORT: '8080' });

    expect(config.port).toBe(8080);
  });
});

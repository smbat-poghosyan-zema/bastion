import { describe, expect, it } from 'vitest';

import { generateES256KeyPair, createTokenService } from '@bastion/auth-core';
import { wellKnownRoutes } from '../../../src/routes/well-known.js';
import { createPluginTestApp } from '../../helpers/app.js';

describe('wellKnownRoutes', () => {
  describe('GET /.well-known/jwks.json', () => {
    it('should return 200 with JWKS containing an EC P-256 signing key', async () => {
      const app = createPluginTestApp();
      const keyPairResult = await generateES256KeyPair('test-key-1');
      if (keyPairResult._tag === 'Err') {
        throw keyPairResult.error;
      }

      const tokenService = createTokenService({
        issuer: 'https://test.example.com',
        keyPair: keyPairResult.value,
      });

      app.tokenService = tokenService;
      await app.register(wellKnownRoutes);

      const response = await app.inject({ method: 'GET', url: '/.well-known/jwks.json' });

      expect(response.statusCode).toBe(200);

      const body = response.json() as { keys: Array<Record<string, unknown>> };
      expect(body.keys).toBeDefined();
      expect(body.keys).toHaveLength(1);

      const key = body.keys[0]!;
      expect(key.kty).toBe('EC');
      expect(key.crv).toBe('P-256');
      expect(key.alg).toBe('ES256');
      expect(key.use).toBe('sig');
      expect(key.kid).toBe('test-key-1');

      await app.close();
    });

    it('should include Cache-Control header with max-age=3600', async () => {
      const app = createPluginTestApp();
      const keyPairResult = await generateES256KeyPair('test-key-1');
      if (keyPairResult._tag === 'Err') {
        throw keyPairResult.error;
      }

      const tokenService = createTokenService({
        issuer: 'https://test.example.com',
        keyPair: keyPairResult.value,
      });

      app.tokenService = tokenService;
      await app.register(wellKnownRoutes);

      const response = await app.inject({ method: 'GET', url: '/.well-known/jwks.json' });

      expect(response.headers['cache-control']).toBe('public, max-age=3600');

      await app.close();
    });

    it('should return 503 when tokenService is not available', async () => {
      const app = createPluginTestApp();
      await app.register(wellKnownRoutes);

      const response = await app.inject({ method: 'GET', url: '/.well-known/jwks.json' });

      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: 'Token service is not available' });

      await app.close();
    });
  });
});

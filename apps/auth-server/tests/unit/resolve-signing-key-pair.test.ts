import { describe, it, expect, vi } from 'vitest';
import { isOk } from '@bastion/auth-types';
import {
  generateES256KeyPair,
  serializeKeyPair,
} from '@bastion/auth-core';

import { resolveSigningKeyPair, SIGNING_KEY_VALKEY_KEY } from '../../src/server.js';
import { createPluginTestApp } from '../helpers/app.js';

describe('resolveSigningKeyPair', () => {
  it('should return a cached key pair from Valkey when one exists', async () => {
    const original = await generateES256KeyPair('cached-key');
    if (!isOk(original)) throw new Error('keygen failed');

    const serialized = await serializeKeyPair(original.value);
    if (!isOk(serialized)) throw new Error('serialize failed');

    const cached = JSON.stringify(serialized.value);

    const app = createPluginTestApp();
    // SAFETY: Override the null valkey decorator with a mock for testing purposes.
    (app as Record<string, unknown>).valkey = {
      get: vi.fn(async (key: string) => (key === SIGNING_KEY_VALKEY_KEY ? cached : null)),
      set: vi.fn(async () => 'OK'),
    };

    const result = await resolveSigningKeyPair(app, 'cached-key');

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.kid).toBe('cached-key');
    expect(app.valkey?.set).not.toHaveBeenCalled();

    await app.close();
  });

  it('should generate a new key pair and store it when Valkey has no cached key', async () => {
    const getMock = vi.fn(async () => null);
    const setMock = vi.fn(async () => 'OK' as const);

    const app = createPluginTestApp();
    // SAFETY: Override the null valkey decorator with a mock for testing purposes.
    (app as Record<string, unknown>).valkey = {
      get: getMock,
      set: setMock,
    };

    const result = await resolveSigningKeyPair(app, 'new-key');

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.kid).toBe('new-key');

    expect(getMock).toHaveBeenCalledWith(SIGNING_KEY_VALKEY_KEY);
    expect(setMock).toHaveBeenCalledOnce();
    expect(setMock.mock.calls[0]?.[0]).toBe(SIGNING_KEY_VALKEY_KEY);

    // Verify the stored value is valid JSON with expected shape
    const storedJson = setMock.mock.calls[0]?.[1] as string;
    const stored = JSON.parse(storedJson) as Record<string, unknown>;
    expect(stored).toHaveProperty('privateJwk');
    expect(stored).toHaveProperty('publicJwk');
    expect(stored).toHaveProperty('kid', 'new-key');

    await app.close();
  });

  it('should fall back to generating a new key pair when Valkey read fails', async () => {
    const app = createPluginTestApp();
    // SAFETY: Override the null valkey decorator with a mock for testing purposes.
    (app as Record<string, unknown>).valkey = {
      get: vi.fn(async () => {
        throw new Error('valkey connection lost');
      }),
      set: vi.fn(async () => 'OK'),
    };

    const result = await resolveSigningKeyPair(app, 'fallback-key');

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.kid).toBe('fallback-key');

    await app.close();
  });

  it('should generate a new key pair when Valkey is null', async () => {
    const app = createPluginTestApp();
    // valkey is already null from createPluginTestApp

    const result = await resolveSigningKeyPair(app, 'no-valkey-key');

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.kid).toBe('no-valkey-key');

    await app.close();
  });

  it('should fall back to generating new keys when cached data is corrupted', async () => {
    const setMock = vi.fn(async () => 'OK' as const);

    const app = createPluginTestApp();
    // SAFETY: Override the null valkey decorator with a mock for testing purposes.
    (app as Record<string, unknown>).valkey = {
      get: vi.fn(async () => '{"privateJwk":{"kty":"EC","crv":"P-256","x":"invalid","d":"invalid"},"publicJwk":{"kty":"EC","crv":"P-256","x":"invalid"},"kid":"corrupted"}'),
      set: setMock,
    };

    const result = await resolveSigningKeyPair(app, 'recovered-key');

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.kid).toBe('recovered-key');

    // Should have stored the newly generated key
    expect(setMock).toHaveBeenCalledOnce();

    await app.close();
  });

  it('should still return the key pair when Valkey write fails', async () => {
    const app = createPluginTestApp();
    // SAFETY: Override the null valkey decorator with a mock for testing purposes.
    (app as Record<string, unknown>).valkey = {
      get: vi.fn(async () => null),
      set: vi.fn(async () => {
        throw new Error('valkey write failed');
      }),
    };

    const result = await resolveSigningKeyPair(app, 'write-fail-key');

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.kid).toBe('write-fail-key');

    await app.close();
  });

  it('should fall back when Valkey returns invalid JSON', async () => {
    const app = createPluginTestApp();
    // SAFETY: Override the null valkey decorator with a mock for testing purposes.
    (app as Record<string, unknown>).valkey = {
      get: vi.fn(async () => 'not-valid-json{{{'),
      set: vi.fn(async () => 'OK'),
    };

    const result = await resolveSigningKeyPair(app, 'bad-json-key');

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.kid).toBe('bad-json-key');

    await app.close();
  });
});

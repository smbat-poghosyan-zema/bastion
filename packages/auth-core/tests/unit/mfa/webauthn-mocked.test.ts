import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isErr, isOk } from '@bastion/auth-types';

const webauthnMocks = vi.hoisted(() => ({
  generateRegistrationOptions: vi.fn(),
  verifyRegistrationResponse: vi.fn(),
  generateAuthenticationOptions: vi.fn(),
  verifyAuthenticationResponse: vi.fn(),
}));

vi.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: webauthnMocks.generateRegistrationOptions,
  verifyRegistrationResponse: webauthnMocks.verifyRegistrationResponse,
  generateAuthenticationOptions: webauthnMocks.generateAuthenticationOptions,
  verifyAuthenticationResponse: webauthnMocks.verifyAuthenticationResponse,
}));

import {
  generateWebAuthnAuthenticationOptions,
  generateWebAuthnRegistrationOptions,
  verifyWebAuthnAuthentication,
  verifyWebAuthnRegistration,
} from '../../../src/mfa/webauthn.js';

import type { WebAuthnConfig } from '../../../src/mfa/webauthn.js';

const testConfig: WebAuthnConfig = {
  rpName: 'Test App',
  rpID: 'localhost',
  origin: 'http://localhost:3000',
};

describe('webauthn mocked paths', () => {
  beforeEach(() => {
    webauthnMocks.generateRegistrationOptions.mockReset();
    webauthnMocks.verifyRegistrationResponse.mockReset();
    webauthnMocks.generateAuthenticationOptions.mockReset();
    webauthnMocks.verifyAuthenticationResponse.mockReset();
  });

  it('should build registration options and map transports when sdk succeeds', async () => {
    webauthnMocks.generateRegistrationOptions.mockResolvedValue({ challenge: 'reg-challenge' });

    const result = await generateWebAuthnRegistrationOptions(testConfig, {
      userId: 'user-123',
      userName: 'user@example.com',
      userDisplayName: 'Test User',
      excludeCredentials: [
        {
          id: 'cred-1',
          publicKey: new Uint8Array([1, 2, 3]),
          counter: 0,
          transports: ['usb'],
        },
      ],
    });

    expect(isOk(result)).toBe(true);
    expect(webauthnMocks.generateRegistrationOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        rpName: 'Test App',
        rpID: 'localhost',
        userName: 'user@example.com',
        userDisplayName: 'Test User',
        excludeCredentials: [{ id: 'cred-1', transports: ['usb'] }],
      }),
    );
  });

  it('should return unknown-error message when registration sdk throws non-error', async () => {
    webauthnMocks.generateRegistrationOptions.mockRejectedValue('failed');

    const result = await generateWebAuthnRegistrationOptions(testConfig, {
      userId: 'user-123',
      userName: 'user@example.com',
      userDisplayName: 'Test User',
    });

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('WEBAUTHN_REG_OPTIONS_FAILED');
      expect(result.error.message).toContain('Unknown error');
    }
  });

  it('should use error message when registration sdk throws Error', async () => {
    webauthnMocks.generateRegistrationOptions.mockRejectedValue(new Error('reg options failed'));

    const result = await generateWebAuthnRegistrationOptions(testConfig, {
      userId: 'user-123',
      userName: 'user@example.com',
      userDisplayName: 'Test User',
    });

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.message).toContain('reg options failed');
    }
  });

  it('should verify registration and inject expected origin/rpid', async () => {
    webauthnMocks.verifyRegistrationResponse.mockResolvedValue({ verified: true });

    // SAFETY: The wrapper forwards this object to the mocked SDK function.
    const opts = { expectedChallenge: 'challenge', response: {} } as Parameters<
      typeof verifyWebAuthnRegistration
    >[1];
    const result = await verifyWebAuthnRegistration(testConfig, opts);

    expect(isOk(result)).toBe(true);
    expect(webauthnMocks.verifyRegistrationResponse).toHaveBeenCalledWith({
      ...opts,
      expectedOrigin: testConfig.origin,
      expectedRPID: testConfig.rpID,
    });
  });

  it('should return sdk error message when registration verification throws error', async () => {
    webauthnMocks.verifyRegistrationResponse.mockRejectedValue(new Error('reg verify fail'));

    // SAFETY: The wrapper forwards this object to the mocked SDK function.
    const opts = { expectedChallenge: 'challenge', response: {} } as Parameters<
      typeof verifyWebAuthnRegistration
    >[1];
    const result = await verifyWebAuthnRegistration(testConfig, opts);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('WEBAUTHN_REG_VERIFY_FAILED');
      expect(result.error.message).toContain('reg verify fail');
    }
  });

  it('should return unknown-error message when registration verification throws non-error', async () => {
    webauthnMocks.verifyRegistrationResponse.mockRejectedValue('reg verify non-error');

    // SAFETY: The wrapper forwards this object to the mocked SDK function.
    const opts = { expectedChallenge: 'challenge', response: {} } as Parameters<
      typeof verifyWebAuthnRegistration
    >[1];
    const result = await verifyWebAuthnRegistration(testConfig, opts);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.message).toContain('Unknown error');
    }
  });

  it('should build authentication options and map transports when sdk succeeds', async () => {
    webauthnMocks.generateAuthenticationOptions.mockResolvedValue({ challenge: 'auth-challenge' });

    const result = await generateWebAuthnAuthenticationOptions(testConfig, {
      allowCredentials: [
        {
          id: 'cred-2',
          publicKey: new Uint8Array([4, 5, 6]),
          counter: 0,
          transports: ['nfc'],
        },
      ],
    });

    expect(isOk(result)).toBe(true);
    expect(webauthnMocks.generateAuthenticationOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        rpID: 'localhost',
        userVerification: 'preferred',
        allowCredentials: [{ id: 'cred-2', transports: ['nfc'] }],
      }),
    );
  });

  it('should return sdk error message when authentication option generation throws error', async () => {
    webauthnMocks.generateAuthenticationOptions.mockRejectedValue(new Error('auth options failed'));

    const result = await generateWebAuthnAuthenticationOptions(testConfig);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('WEBAUTHN_AUTH_OPTIONS_FAILED');
      expect(result.error.message).toContain('auth options failed');
    }
  });

  it('should return unknown-error message when authentication option generation throws non-error', async () => {
    webauthnMocks.generateAuthenticationOptions.mockRejectedValue('auth options non-error');

    const result = await generateWebAuthnAuthenticationOptions(testConfig);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.message).toContain('Unknown error');
    }
  });

  it('should verify authentication and inject expected origin/rpid', async () => {
    webauthnMocks.verifyAuthenticationResponse.mockResolvedValue({ verified: true });

    // SAFETY: The wrapper forwards this object to the mocked SDK function.
    const opts = { expectedChallenge: 'challenge', response: {}, credential: {} } as Parameters<
      typeof verifyWebAuthnAuthentication
    >[1];
    const result = await verifyWebAuthnAuthentication(testConfig, opts);

    expect(isOk(result)).toBe(true);
    expect(webauthnMocks.verifyAuthenticationResponse).toHaveBeenCalledWith({
      ...opts,
      expectedOrigin: testConfig.origin,
      expectedRPID: testConfig.rpID,
    });
  });

  it('should return unknown-error message when authentication verification throws non-error', async () => {
    webauthnMocks.verifyAuthenticationResponse.mockRejectedValue('auth verify failed');

    // SAFETY: The wrapper forwards this object to the mocked SDK function.
    const opts = { expectedChallenge: 'challenge', response: {}, credential: {} } as Parameters<
      typeof verifyWebAuthnAuthentication
    >[1];
    const result = await verifyWebAuthnAuthentication(testConfig, opts);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('WEBAUTHN_AUTH_VERIFY_FAILED');
      expect(result.error.message).toContain('Unknown error');
    }
  });
});

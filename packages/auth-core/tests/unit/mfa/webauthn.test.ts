import { describe, it, expect } from 'vitest';
import { isOk, isErr } from '@bastion/auth-types';

import {
  generateWebAuthnRegistrationOptions,
  generateWebAuthnAuthenticationOptions,
  verifyWebAuthnRegistration,
  verifyWebAuthnAuthentication,
} from '../../../src/mfa/webauthn.js';

import type { WebAuthnConfig } from '../../../src/mfa/webauthn.js';

const testConfig: WebAuthnConfig = {
  rpName: 'Test App',
  rpID: 'localhost',
  origin: 'http://localhost:3000',
};

describe('generateWebAuthnRegistrationOptions', () => {
  it('should return registration options for a new user', async () => {
    const result = await generateWebAuthnRegistrationOptions(testConfig, {
      userId: 'user-123',
      userName: 'user@example.com',
      userDisplayName: 'Test User',
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.rp.name).toBe('Test App');
      expect(result.value.rp.id).toBe('localhost');
      expect(result.value.user.name).toBe('user@example.com');
      expect(result.value.user.displayName).toBe('Test User');
      expect(result.value.challenge).toBeTruthy();
    }
  });

  it('should include exclude credentials when provided', async () => {
    const result = await generateWebAuthnRegistrationOptions(testConfig, {
      userId: 'user-123',
      userName: 'user@example.com',
      userDisplayName: 'Test User',
      excludeCredentials: [
        {
          id: 'cred-id-1',
          publicKey: new Uint8Array([1, 2, 3]),
          counter: 0,
        },
      ],
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.excludeCredentials).toHaveLength(1);
    }
  });

  it('should include credential transports when provided in exclusion list', async () => {
    const result = await generateWebAuthnRegistrationOptions(testConfig, {
      userId: 'user-123',
      userName: 'user@example.com',
      userDisplayName: 'Test User',
      excludeCredentials: [
        {
          id: 'cred-id-2',
          publicKey: new Uint8Array([1, 2, 3]),
          counter: 0,
          transports: ['usb'],
        },
      ],
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.excludeCredentials?.[0]?.transports).toEqual(['usb']);
    }
  });
});

describe('generateWebAuthnAuthenticationOptions', () => {
  it('should return authentication options', async () => {
    const result = await generateWebAuthnAuthenticationOptions(testConfig);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.rpId).toBe('localhost');
      expect(result.value.challenge).toBeTruthy();
    }
  });

  it('should include allowed credentials when provided', async () => {
    const result = await generateWebAuthnAuthenticationOptions(testConfig, {
      allowCredentials: [
        {
          id: 'cred-id-1',
          publicKey: new Uint8Array([1, 2, 3]),
          counter: 5,
          transports: ['usb'],
        },
      ],
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.allowCredentials).toHaveLength(1);
    }
  });
});

describe('verifyWebAuthnRegistration', () => {
  it('should return an error when registration verification fails with invalid input', async () => {
    // SAFETY: This intentionally invalid payload is used to exercise error handling.
    const opts = { expectedChallenge: 'challenge', response: {} } as Parameters<
      typeof verifyWebAuthnRegistration
    >[1];
    const result = await verifyWebAuthnRegistration(testConfig, opts);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('WEBAUTHN_REG_VERIFY_FAILED');
      expect(result.error.message).toContain('Missing credential ID');
    }
  });
});

describe('verifyWebAuthnAuthentication', () => {
  it('should return an error when authentication verification fails with invalid input', async () => {
    // SAFETY: This intentionally invalid payload is used to exercise error handling.
    const opts = { expectedChallenge: 'challenge', response: {}, credential: {} } as Parameters<
      typeof verifyWebAuthnAuthentication
    >[1];
    const result = await verifyWebAuthnAuthentication(testConfig, opts);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('WEBAUTHN_AUTH_VERIFY_FAILED');
      expect(result.error.message).toContain('Missing credential ID');
    }
  });
});

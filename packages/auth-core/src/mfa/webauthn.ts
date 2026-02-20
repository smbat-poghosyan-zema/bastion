import { ok, err, InternalError } from '@bastion/auth-types';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';

import type { Result } from '@bastion/auth-types';
import type {
  GenerateRegistrationOptionsOpts,
  VerifyRegistrationResponseOpts,
  GenerateAuthenticationOptionsOpts,
  VerifyAuthenticationResponseOpts,
  VerifiedRegistrationResponse,
  VerifiedAuthenticationResponse,
} from '@simplewebauthn/server';

/** Configuration for the WebAuthn relying party. */
export interface WebAuthnConfig {
  /** Relying party name displayed to users. */
  readonly rpName: string;
  /** Relying party ID (typically the domain name). */
  readonly rpID: string;
  /** Expected origin for WebAuthn operations (e.g., https://auth.example.com). */
  readonly origin: string;
}

/** Represents a previously registered WebAuthn credential. */
export interface StoredCredential {
  readonly id: string;
  readonly publicKey: Uint8Array;
  readonly counter: number;
  readonly transports?: readonly AuthenticatorTransport[];
}

/** Options for generating registration (attestation) options. */
export interface RegistrationOptionsInput {
  readonly userId: string;
  readonly userName: string;
  readonly userDisplayName: string;
  readonly excludeCredentials?: readonly StoredCredential[];
}

/** Options for generating authentication (assertion) options. */
export interface AuthenticationOptionsInput {
  readonly allowCredentials?: readonly StoredCredential[];
}

/**
 * Generates WebAuthn registration options for a user enrolling a new authenticator.
 *
 * @param config - WebAuthn relying party configuration
 * @param input - User and credential information
 * @returns Result containing the registration options to send to the client
 */
export async function generateWebAuthnRegistrationOptions(
  config: WebAuthnConfig,
  input: RegistrationOptionsInput,
): Promise<Result<Awaited<ReturnType<typeof generateRegistrationOptions>>, InternalError>> {
  try {
    const opts: GenerateRegistrationOptionsOpts = {
      rpName: config.rpName,
      rpID: config.rpID,
      userName: input.userName,
      userDisplayName: input.userDisplayName,
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    };

    if (input.excludeCredentials) {
      opts.excludeCredentials = input.excludeCredentials.map((cred) => {
        const entry: { id: string; transports?: AuthenticatorTransport[] } = { id: cred.id };
        if (cred.transports) {
          entry.transports = cred.transports as AuthenticatorTransport[];
        }
        return entry;
      });
    }

    const options = await generateRegistrationOptions(opts);
    return ok(options);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return err(
      new InternalError(
        `WebAuthn registration options generation failed: ${message}`,
        'WEBAUTHN_REG_OPTIONS_FAILED',
      ),
    );
  }
}

/**
 * Verifies a WebAuthn registration response from the client.
 *
 * @param config - WebAuthn relying party configuration
 * @param opts - Verification options including the response and expected challenge
 * @returns Result containing the verified registration response
 */
export async function verifyWebAuthnRegistration(
  config: WebAuthnConfig,
  opts: Omit<VerifyRegistrationResponseOpts, 'expectedOrigin' | 'expectedRPID'>,
): Promise<Result<VerifiedRegistrationResponse, InternalError>> {
  try {
    const verification = await verifyRegistrationResponse({
      ...opts,
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
    });
    return ok(verification);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return err(
      new InternalError(
        `WebAuthn registration verification failed: ${message}`,
        'WEBAUTHN_REG_VERIFY_FAILED',
      ),
    );
  }
}

/**
 * Generates WebAuthn authentication options for a user signing in.
 *
 * @param config - WebAuthn relying party configuration
 * @param input - Allowed credentials for the authentication
 * @returns Result containing the authentication options to send to the client
 */
export async function generateWebAuthnAuthenticationOptions(
  config: WebAuthnConfig,
  input: AuthenticationOptionsInput = {},
): Promise<Result<Awaited<ReturnType<typeof generateAuthenticationOptions>>, InternalError>> {
  try {
    const opts: GenerateAuthenticationOptionsOpts = {
      rpID: config.rpID,
      userVerification: 'preferred',
    };

    if (input.allowCredentials) {
      opts.allowCredentials = input.allowCredentials.map((cred) => {
        const entry: { id: string; transports?: AuthenticatorTransport[] } = { id: cred.id };
        if (cred.transports) {
          entry.transports = cred.transports as AuthenticatorTransport[];
        }
        return entry;
      });
    }

    const options = await generateAuthenticationOptions(opts);
    return ok(options);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return err(
      new InternalError(
        `WebAuthn authentication options generation failed: ${message}`,
        'WEBAUTHN_AUTH_OPTIONS_FAILED',
      ),
    );
  }
}

/**
 * Verifies a WebAuthn authentication response from the client.
 *
 * @param config - WebAuthn relying party configuration
 * @param opts - Verification options including the response, expected challenge, and credential
 * @returns Result containing the verified authentication response
 */
export async function verifyWebAuthnAuthentication(
  config: WebAuthnConfig,
  opts: Omit<VerifyAuthenticationResponseOpts, 'expectedOrigin' | 'expectedRPID'>,
): Promise<Result<VerifiedAuthenticationResponse, InternalError>> {
  try {
    const verification = await verifyAuthenticationResponse({
      ...opts,
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
    });
    return ok(verification);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return err(
      new InternalError(
        `WebAuthn authentication verification failed: ${message}`,
        'WEBAUTHN_AUTH_VERIFY_FAILED',
      ),
    );
  }
}

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

import { createAuthzClient, loadAuthorizationModel } from '@bastion/auth-authz';
import {
  createPasswordService,
  createTokenService,
  createMFAService,
  generateES256KeyPair,
  serializeKeyPair,
  deserializeKeyPair,
} from '@bastion/auth-core';
import Fastify from 'fastify';

import { loadConfig } from './config/index.js';
import { bodyLimitPlugin } from './middleware/body-limit.js';
import { csrfProtectionPlugin } from './middleware/csrf-protection.js';
import { registerErrorHandler } from './middleware/error-handler.js';
import { registerRequestLogger } from './middleware/request-logger.js';
import { responseSanitizationPlugin } from './middleware/response-sanitization.js';
import { urlSanitizationPlugin } from './middleware/url-sanitization.js';
import { authPlugin } from './plugins/auth.js';
import { databasePlugin } from './plugins/database.js';
import { rateLimitPlugin } from './plugins/rate-limit.js';
import { securityHeadersPlugin } from './plugins/security-headers.js';
import { sessionPlugin } from './plugins/session.js';
import { tenantPlugin } from './plugins/tenant.js';
import { valkeyPlugin } from './plugins/valkey.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { mfaRoutes } from './routes/mfa.js';
import { sessionRoutes } from './routes/sessions.js';
import { socialAuthRoutes } from './routes/social-auth.js';
import { wellKnownRoutes } from './routes/well-known.js';
import { createAdminService } from './services/admin-service.js';
import { createAuthService } from './services/auth-service.js';
import { createMFAServerService } from './services/mfa-service.js';
import { createSocialAuthService } from './services/social-auth-service.js';

import type { AppConfig } from './config/index.js';
import type { TokenVerifier } from './plugins/auth.js';
import type { ReadinessCheck } from './plugins/readiness.js';
import type { AdminService } from './services/admin-service.js';
import type { AuthService } from './services/auth-service.js';
import type { MFAServerService, MFAServerServiceDeps } from './services/mfa-service.js';
import type { SocialAuthService } from './services/social-auth-service.js';
import type { AuthzClient } from '@bastion/auth-authz';
import type { ES256KeyPair, SessionStore, TokenService } from '@bastion/auth-core';
import type { InternalError, Result } from '@bastion/auth-types';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance } from 'fastify';

/** Options for constructing a Fastify application instance. */
export interface CreateAppOptions {
  readonly config?: AppConfig;
  readonly enableInfrastructurePlugins?: boolean;
  readonly logger?: boolean;
  readonly authService?: AuthService;
  readonly sessionStore?: SessionStore;
  readonly mfaServerService?: MFAServerService;
  readonly adminService?: AdminService;
  readonly authzClient?: AuthzClient;
  readonly socialAuthService?: SocialAuthService;
}

/** Options for starting the auth server process. */
export interface StartOptions {
  readonly config?: AppConfig;
  readonly appFactory?: (options: CreateAppOptions) => Promise<FastifyInstance>;
}

/**
 * Creates the Fastify auth-server application.
 *
 * @param options - Application factory options.
 * @returns Fully registered Fastify instance.
 */
export async function createApp(options: CreateAppOptions = {}): Promise<FastifyInstance> {
  const config = options.config ?? loadConfig();
  const fastify = Fastify({
    logger: options.logger ?? false,
    disableRequestLogging: true,
  });

  decorateCore(fastify, config);

  const enableInfrastructurePlugins = options.enableInfrastructurePlugins ?? true;

  await fastify.register(databasePlugin, { enabled: enableInfrastructurePlugins });
  await fastify.register(valkeyPlugin, { enabled: enableInfrastructurePlugins });
  await fastify.register(sessionPlugin);

  // WHY: Auth plugin needs a token verifier, but the real tokenService is created
  // later in resolveServices (which depends on infrastructure plugins being ready).
  // We use a deferred verifier that delegates to the real one once wired.
  const deferredVerifier = createDeferredTokenVerifier();
  await fastify.register(authPlugin, { tokenVerifier: deferredVerifier });

  await fastify.register(tenantPlugin);
  await fastify.register(rateLimitPlugin);
  await fastify.register(securityHeadersPlugin);
  await fastify.register(bodyLimitPlugin);
  await fastify.register(urlSanitizationPlugin);
  await fastify.register(csrfProtectionPlugin);
  await fastify.register(responseSanitizationPlugin);

  registerErrorHandler(fastify);
  registerRequestLogger(fastify);

  await fastify.register(healthRoutes);
  await fastify.register(wellKnownRoutes);

  // WHY: Auto-wire services when infrastructure plugins are active and services
  // are not explicitly injected (production mode). Tests inject mock services.
  const services = await resolveServices(fastify, config, options, deferredVerifier);

  if (services.authService !== undefined) {
    await fastify.register(authRoutes, { authService: services.authService });
  }

  if (services.mfaServerService !== undefined) {
    await fastify.register(mfaRoutes, { mfaServerService: services.mfaServerService });
  }

  if (services.sessionStore !== undefined) {
    await fastify.register(sessionRoutes, { sessionStore: services.sessionStore });
  }

  if (services.adminService !== undefined && services.authzClient !== undefined) {
    await fastify.register(adminRoutes, {
      adminService: services.adminService,
      authzClient: services.authzClient,
    });
  }

  if (services.socialAuthService !== undefined) {
    await fastify.register(socialAuthRoutes, {
      socialAuthService: services.socialAuthService,
    });
  }

  return fastify;
}

/**
 * Starts the auth-server listener for production usage.
 *
 * @param options - Runtime start options.
 */
export async function start(options: StartOptions = {}): Promise<void> {
  const config = options.config ?? loadConfig();
  const appFactory = options.appFactory ?? createApp;
  let fastify;
  try {
    fastify = await appFactory({ config, logger: true });
  } catch (error: unknown) {
    // WHY: Console fallback ensures startup errors are visible before Fastify logger is available
    // eslint-disable-next-line no-console
    console.error('Failed to create app:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  try {
    await fastify.listen({
      port: config.server.port,
      host: config.server.host,
    });
  } catch (error: unknown) {
    fastify.log.error(
      {
        error: error instanceof Error ? error.message : String(error),
      },
      'Failed to start auth-server.',
    );
    await fastify.close();
    process.exit(1);
  }
}

interface ResolvedServices {
  authService: AuthService | undefined;
  mfaServerService: MFAServerService | undefined;
  sessionStore: SessionStore | undefined;
  adminService: AdminService | undefined;
  authzClient: AuthzClient | undefined;
  socialAuthService: SocialAuthService | undefined;
}

/**
 * Resolves service instances, preferring explicitly provided ones. When infrastructure
 * plugins are active and services are not injected, creates them automatically.
 *
 * @param fastify - The Fastify instance (after infrastructure plugin registration)
 * @param config - Application configuration
 * @param options - CreateApp options with optional service overrides
 * @returns Resolved service instances
 */
async function resolveServices(
  fastify: FastifyInstance,
  config: AppConfig,
  options: CreateAppOptions,
  deferredVerifier?: DeferredTokenVerifier,
): Promise<ResolvedServices> {
  // If services are explicitly provided (e.g. in tests), use them directly
  if (options.authService !== undefined) {
    return {
      authService: options.authService,
      mfaServerService: options.mfaServerService,
      sessionStore: options.sessionStore ?? fastify.sessionStore ?? undefined,
      adminService: options.adminService,
      authzClient: options.authzClient,
      socialAuthService: options.socialAuthService,
    };
  }

  // No database means no infrastructure — nothing to wire
  if (fastify.database === null) {
    return {
      authService: undefined,
      mfaServerService: undefined,
      sessionStore: undefined,
      adminService: undefined,
      authzClient: undefined,
      socialAuthService: undefined,
    };
  }

  // SAFETY: The typed Drizzle db with schema is a superset of plain NodePgDatabase
  const db = fastify.database.db as unknown as NodePgDatabase;
  const passwordService = createPasswordService();

  const signingKeyId = 'bastion-key-1';
  const keyPairResult = await resolveSigningKeyPair(fastify, signingKeyId);
  if (keyPairResult._tag === 'Err') {
    throw keyPairResult.error;
  }

  const tokenService = createTokenService({
    issuer: config.token.issuer,
    keyPair: keyPairResult.value,
  });

  // WHY: Expose tokenService on the Fastify instance so routes (e.g. JWKS) can access it.
  fastify.tokenService = tokenService;

  // WHY: Wire up the deferred token verifier now that tokenService is ready.
  // This makes the auth plugin's preHandler use the real token verification.
  if (deferredVerifier !== undefined) {
    deferredVerifier.setDelegate(tokenService);
  }

  const sessionStore = options.sessionStore ?? fastify.sessionStore ?? undefined;

  const mfaService = createMFAService({
    webAuthnConfig: {
      rpName: 'Bastion Auth',
      rpID: 'localhost',
      origin: config.token.issuer,
    },
  });

  // WHY: issueTokens is extracted as a standalone function so both authService
  // and mfaServerService can share it without a circular dependency.
  const issueTokensFn: MFAServerServiceDeps['issueTokens'] = async (
    userId, tenantId, scopes, ipAddress, userAgent,
  ) => {
    const { randomUUID } = await import('node:crypto');
    const { findUserById } = await import('@bastion/auth-db');
    const mfaUser = await findUserById(db, userId);
    const jti = randomUUID();
    const accessTokenResult = await tokenService.createAccessToken(
      {
        sub: userId,
        tenant_id: tenantId,
        scopes,
        ...(mfaUser?.email !== undefined ? { email: mfaUser.email } : {}),
        ...(mfaUser?.displayName !== undefined ? { display_name: mfaUser.displayName } : {}),
      },
      jti,
    );
    if (accessTokenResult._tag === 'Err') {
      throw accessTokenResult.error;
    }

    const refreshTokenResult = tokenService.generateRefreshToken();
    if (refreshTokenResult._tag === 'Err') {
      throw refreshTokenResult.error;
    }

    const { insertRefreshToken } = await import('@bastion/auth-db');
    const familyId = randomUUID();
    const expiresAt = new Date(Date.now() + config.token.refreshTokenTtlSeconds * 1000);

    await insertRefreshToken(db, {
      userId,
      tenantId,
      clientId: tenantId,
      familyId,
      tokenHash: refreshTokenResult.value.hash,
      expiresAt,
    });

    if (sessionStore !== undefined) {
      const sessionExpiresAt = new Date(Date.now() + config.token.accessTokenTtlSeconds * 1000);
      await sessionStore.create({
        userId,
        tenantId,
        ipAddress,
        userAgent,
        expiresAt: sessionExpiresAt,
      });
    }

    return {
      accessToken: accessTokenResult.value,
      tokenType: 'Bearer' as const,
      expiresIn: config.token.accessTokenTtlSeconds,
      refreshToken: refreshTokenResult.value.token,
    };
  };

  const mfaServerService = createMFAServerService({
    db,
    mfaService,
    issueTokens: issueTokensFn,
  });

  // WHY: OpenFGA may not be configured (e.g. in tests or minimal deployments).
  // Admin routes are only registered when both adminService and authzClient are available.
  // Created before authService so sign-up can write membership tuples.
  let authzClient: AuthzClient | undefined;
  let adminService: AdminService | undefined;
  try {
    const noopLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
    authzClient = createAuthzClient({
      config: { apiUrl: config.openfga.apiUrl, storeId: config.openfga.storeId },
      logger: noopLogger,
    });

    adminService = createAdminService({
      db,
      passwordService,
      authzClient,
    });

    // WHY: Bootstrap the authorization model on startup so permission checks work
    // without manual model creation. Runs once; failure is non-fatal.
    await bootstrapAuthorizationModel(authzClient);
  } catch {
    // WHY: OpenFGA client creation fails if storeId is not a valid ULID.
    // This is acceptable — admin routes will simply not be registered.
  }

  // WHY: exactOptionalPropertyTypes requires we only pass authzClient when defined
  const authServiceDeps = {
    db,
    passwordService,
    tokenService,
    // SAFETY: sessionStore is guaranteed to exist when database is available (Valkey plugin runs first)
    sessionStore: sessionStore!,
    accessTokenTtlSeconds: config.token.accessTokenTtlSeconds,
    refreshTokenTtlSeconds: config.token.refreshTokenTtlSeconds,
    mfaServerService,
    ...(authzClient !== undefined ? { authzClient } : {}),
  };
  const authService = createAuthService(authServiceDeps);

  // WHY: Social auth is optional and controlled by config. When enabled, it
  // requires Valkey for state/ticket storage and the social provider adapter.
  let socialAuthService: SocialAuthService | undefined;
  if (config.socialAuth.enabled && fastify.valkey !== null) {
    const { createSocialProvider, createOAuthStateManager } = await import('@bastion/auth-core');

    const oidcClient = createSocialProvider({
      clientId: config.socialAuth.google.clientId,
      clientSecret: config.socialAuth.google.clientSecret,
      callbackUrl: config.socialAuth.callbackUrl,
    });

    const oauthStateManager = createOAuthStateManager({
      redis: fastify.valkey,
    });

    socialAuthService = createSocialAuthService({
      db,
      oidcClient,
      stateManager: oauthStateManager,
      tokenService,
      // SAFETY: sessionStore is guaranteed to exist when database is available
      sessionStore: sessionStore!,
      valkey: fastify.valkey,
      config,
      ...(authzClient !== undefined ? { authzClient } : {}),
    });
  }

  return {
    authService,
    mfaServerService,
    sessionStore,
    adminService,
    authzClient,
    socialAuthService,
  };
}

/** Token verifier that delegates to the real tokenService once wired. */
interface DeferredTokenVerifier extends TokenVerifier {
  setDelegate: (tokenService: TokenService) => void;
}

/**
 * Creates a token verifier that defers to a real tokenService.
 * Before wiring, falls back to AUTH_NOT_CONFIGURED error.
 *
 * @returns A deferred token verifier instance.
 */
function createDeferredTokenVerifier(): DeferredTokenVerifier {
  let delegate: TokenService | null = null;

  return {
    setDelegate(tokenService: TokenService): void {
      delegate = tokenService;
    },
    async verify(token: string) {
      if (delegate === null) {
        // SECURITY: Import dynamically to avoid circular deps at module level
        const { AuthenticationError: AuthErr } = await import('@bastion/auth-types');
        throw new AuthErr('Bearer token verification is not configured.', 'AUTH_NOT_CONFIGURED');
      }
      const result = await delegate.verifyAccessToken(token);
      if (result._tag === 'Err') {
        throw result.error;
      }
      return {
        sub: result.value.sub,
        scopes: result.value.scopes,
        tenantId: result.value.tenant_id,
      };
    },
  };
}

/** Valkey key used to persist the ES256 signing key pair across restarts. */
export const SIGNING_KEY_VALKEY_KEY = 'bastion:signing-keys:es256';

/**
 * Loads a persisted signing key pair from Valkey or generates a new one.
 *
 * WHY: Without persistence, every server restart invalidates all previously
 * issued access tokens because the signing key changes.
 *
 * @param fastify - Fastify instance with optional Valkey decorator.
 * @param kid - Key ID to assign to the key pair.
 * @returns Result containing the resolved ES256 key pair or an InternalError.
 */
export async function resolveSigningKeyPair(
  fastify: FastifyInstance,
  kid: string,
): Promise<Result<ES256KeyPair, InternalError>> {
  // WHY: Attempt to load cached key pair from Valkey to survive restarts.
  if (fastify.valkey !== null) {
    try {
      const cached = await fastify.valkey.get(SIGNING_KEY_VALKEY_KEY);
      if (cached !== null) {
        // SAFETY: JSON.parse returns unknown; we trust the structure because we
        // wrote it via serializeKeyPair in the SET path below. deserializeKeyPair
        // validates the JWK contents via jose importJWK and returns Err on failure.
        const serialized = JSON.parse(cached) as Parameters<typeof deserializeKeyPair>[0];
        const deserializeResult = await deserializeKeyPair(serialized);
        if (deserializeResult._tag === 'Ok') {
          return deserializeResult;
        }
        // WHY: If deserialization fails (e.g. corrupted data), fall through to generate new keys.
      }
    } catch {
      // WHY: If Valkey read fails, fall through to generate a new key pair.
    }
  }

  const keyPairResult = await generateES256KeyPair(kid);
  if (keyPairResult._tag === 'Err') {
    return keyPairResult;
  }

  // WHY: Persist the newly generated key pair to Valkey so it survives restarts.
  if (fastify.valkey !== null) {
    try {
      const serializeResult = await serializeKeyPair(keyPairResult.value);
      if (serializeResult._tag === 'Ok') {
        await fastify.valkey.set(
          SIGNING_KEY_VALKEY_KEY,
          JSON.stringify(serializeResult.value),
        );
      }
    } catch {
      // WHY: If Valkey write fails, the key pair still works for this process lifetime.
    }
  }

  return keyPairResult;
}

/**
 * Bootstraps the OpenFGA authorization model on startup.
 * Loads the model JSON, parses it, and writes it to the store.
 * Failure is non-fatal — a warning is logged but the server continues.
 *
 * @param authzClient - The authorization client to write the model to
 */
export async function bootstrapAuthorizationModel(authzClient: AuthzClient): Promise<void> {
  try {
    const require = createRequire(import.meta.url);
    const modelJson: unknown = require('@bastion/auth-authz/models/authorization-model.json');
    // WHY: Validate the model structure before writing to catch config errors early
    loadAuthorizationModel(modelJson);
    // WHY: Pass the raw JSON to writeModel because our TypeDefinition readonly types
    // are structurally incompatible with the SDK's mutable TypeDefinition type
    await authzClient.writeModel(modelJson as Parameters<AuthzClient['writeModel']>[0]);
  } catch {
    // WHY: Model write failure is non-fatal — the model may already exist,
    // or OpenFGA may be temporarily unavailable. Admin routes will fail
    // individually with AUTHZ_CHECK_FAILED if the model is truly missing.
  }
}

function decorateCore(fastify: FastifyInstance, config: AppConfig): void {
  const readinessChecks: ReadinessCheck[] = [];

  fastify.decorate('config', config);
  fastify.decorate('tokenService', null);
  fastify.decorate('readinessChecks', readinessChecks);
  fastify.decorate('addReadinessCheck', (check: ReadinessCheck) => {
    readinessChecks.push(check);
  });
}

/* c8 ignore next 3 */
if (isExecutedDirectly()) {
  void start();
}

/* c8 ignore start */
function isExecutedDirectly(): boolean {
  const entryFilePath = process.argv[1];
  if (entryFilePath === undefined) {
    return false;
  }

  return import.meta.url === pathToFileURL(entryFilePath).href;
}
/* c8 ignore stop */

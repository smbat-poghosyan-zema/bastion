import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { JWTPayload } from 'jose';

const mockJwtVerify = vi.fn();

vi.mock('jose', async (importOriginal) => {
  const original = await importOriginal<typeof import('jose')>();
  return {
    ...original,
    jwtVerify: mockJwtVerify,
    createRemoteJWKSet: vi.fn().mockReturnValue(vi.fn()),
  };
});

// WHY: Must import after vi.mock so the mock is in effect
const { bastionAuthPlugin } = await import('../../src/middleware/fastify-auth.js');

const MOCK_OPTIONS = {
  jwksUrl: 'https://auth.example.com/.well-known/jwks.json',
  issuer: 'https://auth.example.com',
  audience: 'bastion-api',
};

const VALID_PAYLOAD: JWTPayload = {
  sub: 'user-123',
  iss: 'https://auth.example.com',
  aud: 'bastion-api',
  exp: Math.floor(Date.now() / 1000) + 3600,
  iat: Math.floor(Date.now() / 1000),
};

describe('bastionAuthPlugin', () => {
  let decorateRequestSpy: ReturnType<typeof vi.fn>;
  let addHookSpy: ReturnType<typeof vi.fn>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let onRequestHandler: (...args: any[]) => Promise<void>;

  beforeEach(() => {
    vi.clearAllMocks();
    decorateRequestSpy = vi.fn();
    addHookSpy = vi.fn().mockImplementation((_hook: string, handler: unknown) => {
      onRequestHandler = handler as typeof onRequestHandler;
    });
  });

  it('should register the onRequest hook when plugin is registered', async () => {
    const plugin = bastionAuthPlugin(MOCK_OPTIONS);

    await plugin({
      decorateRequest: decorateRequestSpy,
      addHook: addHookSpy,
    });

    expect(decorateRequestSpy).toHaveBeenCalledWith('bastionUser', undefined);
    expect(addHookSpy).toHaveBeenCalledWith('onRequest', expect.any(Function));
  });

  it('should return 401 when Authorization header is missing', async () => {
    const plugin = bastionAuthPlugin(MOCK_OPTIONS);

    await plugin({
      decorateRequest: decorateRequestSpy,
      addHook: addHookSpy,
    });

    const sendSpy = vi.fn();
    const codeSpy = vi.fn().mockReturnValue({ send: sendSpy });
    const request = { headers: {} as Record<string, string | undefined> };
    const reply = { code: codeSpy };

    await onRequestHandler(request, reply);

    expect(codeSpy).toHaveBeenCalledWith(401);
    expect(sendSpy).toHaveBeenCalledWith({
      error: {
        code: 'AUTH_MISSING_TOKEN',
        message: 'Missing or invalid Authorization header',
        statusCode: 401,
      },
    });
  });

  it('should return 401 when Authorization header does not start with Bearer', async () => {
    const plugin = bastionAuthPlugin(MOCK_OPTIONS);

    await plugin({
      decorateRequest: decorateRequestSpy,
      addHook: addHookSpy,
    });

    const sendSpy = vi.fn();
    const codeSpy = vi.fn().mockReturnValue({ send: sendSpy });
    const request = { headers: { authorization: 'Basic abc123' } };
    const reply = { code: codeSpy };

    await onRequestHandler(request, reply);

    expect(codeSpy).toHaveBeenCalledWith(401);
  });

  it('should set bastionUser when token is valid', async () => {
    mockJwtVerify.mockResolvedValue({
      payload: VALID_PAYLOAD,
      protectedHeader: { alg: 'ES256' },
    });

    const plugin = bastionAuthPlugin(MOCK_OPTIONS);

    await plugin({
      decorateRequest: decorateRequestSpy,
      addHook: addHookSpy,
    });

    const request: { headers: Record<string, string | undefined>; bastionUser?: JWTPayload } = {
      headers: { authorization: 'Bearer valid-token' },
    };
    const sendSpy = vi.fn();
    const codeSpy = vi.fn().mockReturnValue({ send: sendSpy });
    const reply = { code: codeSpy };

    await onRequestHandler(request, reply);

    expect(request.bastionUser).toEqual(VALID_PAYLOAD);
    expect(codeSpy).not.toHaveBeenCalled();
  });

  it('should return 401 error response when token verification fails', async () => {
    mockJwtVerify.mockRejectedValue(new Error('Token expired'));

    const plugin = bastionAuthPlugin(MOCK_OPTIONS);

    await plugin({
      decorateRequest: decorateRequestSpy,
      addHook: addHookSpy,
    });

    const request = { headers: { authorization: 'Bearer expired-token' } };
    const sendSpy = vi.fn();
    const codeSpy = vi.fn().mockReturnValue({ send: sendSpy });
    const reply = { code: codeSpy };

    await onRequestHandler(request, reply);

    expect(codeSpy).toHaveBeenCalledWith(401);
    expect(sendSpy).toHaveBeenCalledWith({
      error: {
        code: 'AUTH_INVALID_TOKEN',
        message: 'Token expired',
        statusCode: 401,
      },
    });
  });

  it('should return generic message when verification throws non-Error', async () => {
    mockJwtVerify.mockRejectedValue('string-error');

    const plugin = bastionAuthPlugin(MOCK_OPTIONS);

    await plugin({
      decorateRequest: decorateRequestSpy,
      addHook: addHookSpy,
    });

    const request = { headers: { authorization: 'Bearer bad-token' } };
    const sendSpy = vi.fn();
    const codeSpy = vi.fn().mockReturnValue({ send: sendSpy });
    const reply = { code: codeSpy };

    await onRequestHandler(request, reply);

    expect(sendSpy).toHaveBeenCalledWith({
      error: {
        code: 'AUTH_INVALID_TOKEN',
        message: 'Token verification failed',
        statusCode: 401,
      },
    });
  });

  it('should set fastify display name on the plugin function', () => {
    const plugin = bastionAuthPlugin(MOCK_OPTIONS);
    expect(plugin[Symbol.for('fastify.display-name')]).toBe('bastion-auth');
  });

  it('should create plugin when called with valid options', () => {
    const plugin = bastionAuthPlugin(MOCK_OPTIONS);
    expect(plugin).toBeDefined();
    expect(typeof plugin).toBe('function');
  });
});

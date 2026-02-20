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
const { bastionAuthMiddleware } = await import('../../src/middleware/express-auth.js');

import type {
  BastionExpressRequest,
  BastionExpressResponse,
} from '../../src/middleware/express-auth.js';

const MOCK_OPTIONS = {
  jwksUrl: 'https://auth.example.com/.well-known/jwks.json',
  issuer: 'https://auth.example.com',
  audience: 'bastion-api',
};

const VALID_PAYLOAD: JWTPayload = {
  sub: 'user-456',
  iss: 'https://auth.example.com',
  aud: 'bastion-api',
  exp: Math.floor(Date.now() / 1000) + 3600,
  iat: Math.floor(Date.now() / 1000),
};

describe('bastionAuthMiddleware', () => {
  let jsonSpy: ReturnType<typeof vi.fn>;
  let statusSpy: ReturnType<typeof vi.fn>;
  let nextSpy: ReturnType<typeof vi.fn>;
  let res: BastionExpressResponse;

  beforeEach(() => {
    vi.clearAllMocks();
    jsonSpy = vi.fn();
    statusSpy = vi.fn().mockReturnValue({ json: jsonSpy });
    res = { status: statusSpy } as unknown as BastionExpressResponse;
    nextSpy = vi.fn();
  });

  it('should return 401 when Authorization header is missing', () => {
    const middleware = bastionAuthMiddleware(MOCK_OPTIONS);

    const req: BastionExpressRequest = { headers: {} };
    middleware(req, res, nextSpy);

    expect(statusSpy).toHaveBeenCalledWith(401);
    expect(jsonSpy).toHaveBeenCalledWith({
      error: {
        code: 'AUTH_MISSING_TOKEN',
        message: 'Missing or invalid Authorization header',
        statusCode: 401,
      },
    });
    expect(nextSpy).not.toHaveBeenCalled();
  });

  it('should return 401 when Authorization header is undefined', () => {
    const middleware = bastionAuthMiddleware(MOCK_OPTIONS);

    const req: BastionExpressRequest = { headers: { authorization: undefined } };
    middleware(req, res, nextSpy);

    expect(statusSpy).toHaveBeenCalledWith(401);
  });

  it('should return 401 when Authorization header does not start with Bearer', () => {
    const middleware = bastionAuthMiddleware(MOCK_OPTIONS);

    const req: BastionExpressRequest = { headers: { authorization: 'Basic abc' } };
    middleware(req, res, nextSpy);

    expect(statusSpy).toHaveBeenCalledWith(401);
    expect(nextSpy).not.toHaveBeenCalled();
  });

  it('should set bastionUser and call next when token is valid', async () => {
    mockJwtVerify.mockResolvedValue({
      payload: VALID_PAYLOAD,
      protectedHeader: { alg: 'ES256' },
    });

    const middleware = bastionAuthMiddleware(MOCK_OPTIONS);

    const req: BastionExpressRequest = { headers: { authorization: 'Bearer valid-token' } };
    middleware(req, res, nextSpy);

    await vi.waitFor(() => {
      expect(nextSpy).toHaveBeenCalled();
    });

    expect(req.bastionUser).toEqual(VALID_PAYLOAD);
    expect(statusSpy).not.toHaveBeenCalled();
  });

  it('should return 401 when token verification fails', async () => {
    mockJwtVerify.mockRejectedValue(new Error('Invalid signature'));

    const middleware = bastionAuthMiddleware(MOCK_OPTIONS);

    const req: BastionExpressRequest = { headers: { authorization: 'Bearer bad-token' } };
    middleware(req, res, nextSpy);

    await vi.waitFor(() => {
      expect(statusSpy).toHaveBeenCalled();
    });

    expect(statusSpy).toHaveBeenCalledWith(401);
    expect(jsonSpy).toHaveBeenCalledWith({
      error: {
        code: 'AUTH_INVALID_TOKEN',
        message: 'Invalid signature',
        statusCode: 401,
      },
    });
    expect(nextSpy).not.toHaveBeenCalled();
  });

  it('should return generic message when verification throws non-Error', async () => {
    mockJwtVerify.mockRejectedValue('string-error');

    const middleware = bastionAuthMiddleware(MOCK_OPTIONS);

    const req: BastionExpressRequest = { headers: { authorization: 'Bearer bad-token' } };
    middleware(req, res, nextSpy);

    await vi.waitFor(() => {
      expect(jsonSpy).toHaveBeenCalled();
    });

    expect(jsonSpy).toHaveBeenCalledWith({
      error: {
        code: 'AUTH_INVALID_TOKEN',
        message: 'Token verification failed',
        statusCode: 401,
      },
    });
  });

  it('should create middleware when called with valid options', () => {
    const middleware = bastionAuthMiddleware(MOCK_OPTIONS);
    expect(middleware).toBeDefined();
    expect(typeof middleware).toBe('function');
  });

  it('should return a named function called bastionAuth', () => {
    const middleware = bastionAuthMiddleware(MOCK_OPTIONS);
    expect(middleware.name).toBe('bastionAuth');
  });
});

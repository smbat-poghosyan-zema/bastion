import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// WHY: Arctic's Google class is mocked to unit-test the wrapper logic without
// making real HTTP calls to Google's OAuth endpoints.
vi.mock('arctic', () => {
  const mockGoogle = vi.fn().mockImplementation(() => ({
    createAuthorizationURL: vi
      .fn()
      .mockReturnValue(
        new URL('https://accounts.google.com/o/oauth2/auth?state=test-state&code_challenge=cc'),
      ),
    validateAuthorizationCode: vi.fn().mockResolvedValue({
      idToken: () => 'mock.id.token',
      accessToken: () => 'mock-access-token',
    }),
  }));

  return {
    Google: mockGoogle,
    generateCodeVerifier: vi.fn().mockReturnValue('arctic-code-verifier'),
    generateState: vi.fn().mockReturnValue('arctic-state'),
  };
});

// WHY: decodeJwt is mocked so we can control what ID token claims are returned
// without needing a real signed JWT.
vi.mock('jose', () => ({
  decodeJwt: vi.fn().mockReturnValue({
    sub: 'google-sub-123',
    email: 'user@example.com',
    email_verified: true,
    name: 'Test User',
    picture: 'https://example.com/pic.jpg',
  }),
}));

import * as arctic from 'arctic';
import * as jose from 'jose';

import {
  createSocialProvider,
  generatePKCECodeVerifier,
  generateOAuthState,
  generateOAuthNonce,
} from '../../../src/oauth/social-provider.js';

const TEST_CONFIG = {
  clientId: 'test-client-id',
  clientSecret: 'test-client-secret',
  callbackUrl: 'http://localhost:3000/callback',
};

// WHY: A fresh fetch mock is needed for each test so we can control the
// userinfo endpoint response independently per scenario.
function mockFetchSuccess(body: Record<string, unknown> = {}): void {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response);
}

function mockFetchFailure(): void {
  global.fetch = vi.fn().mockRejectedValue(new Error('network error'));
}

describe('createSocialProvider', () => {
  let GoogleMock: ReturnType<typeof vi.fn>;
  let googleInstance: {
    createAuthorizationURL: ReturnType<typeof vi.fn>;
    validateAuthorizationCode: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();

    // Re-wire the Google mock instance so tests can inspect calls
    GoogleMock = vi.mocked(arctic.Google);
    googleInstance = {
      createAuthorizationURL: vi
        .fn()
        .mockReturnValue(
          new URL(
            'https://accounts.google.com/o/oauth2/auth?state=test-state&code_challenge=cc',
          ),
        ),
      validateAuthorizationCode: vi.fn().mockResolvedValue({
        idToken: () => 'mock.id.token',
        accessToken: () => 'mock-access-token',
      }),
    };
    GoogleMock.mockImplementation(() => googleInstance);

    vi.mocked(jose.decodeJwt).mockReturnValue({
      sub: 'google-sub-123',
      email: 'user@example.com',
      email_verified: true,
      name: 'Test User',
      picture: 'https://example.com/pic.jpg',
    });

    mockFetchSuccess({
      sub: 'google-sub-123',
      email: 'user@example.com',
      email_verified: true,
      name: 'Test User',
      picture: 'https://example.com/pic.jpg',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('buildAuthorizationUrl', () => {
    it('should build authorization URL with correct params', async () => {
      // Arrange
      const provider = createSocialProvider(TEST_CONFIG);

      // Act
      const result = await provider.buildAuthorizationUrl({
        state: 'test-state',
        codeVerifier: 'test-verifier',
        nonce: 'test-nonce',
        scopes: ['profile', 'email'],
      });

      // Assert
      expect(result._tag).toBe('Ok');
      if (result._tag === 'Ok') {
        expect(typeof result.value).toBe('string');
        expect(result.value).toContain('https://accounts.google.com');
      }
      expect(googleInstance.createAuthorizationURL).toHaveBeenCalledWith(
        'test-state',
        'test-verifier',
        expect.arrayContaining(['profile', 'email']),
      );
    });

    it('should return error when authorization URL building fails', async () => {
      // Arrange
      googleInstance.createAuthorizationURL.mockImplementation(() => {
        throw new Error('URL construction error');
      });
      const provider = createSocialProvider(TEST_CONFIG);

      // Act
      const result = await provider.buildAuthorizationUrl({
        state: 'test-state',
        codeVerifier: 'test-verifier',
        nonce: 'test-nonce',
      });

      // Assert
      expect(result._tag).toBe('Err');
      if (result._tag === 'Err') {
        expect(result.error.code).toBe('SOCIAL_AUTH_URL_FAILED');
      }
    });
  });

  describe('exchangeCode', () => {
    it('should exchange code and return user info', async () => {
      // Arrange
      const provider = createSocialProvider(TEST_CONFIG);
      const callbackUrl =
        'http://localhost:3000/callback?code=auth-code-123&state=test-state';

      // Act
      const result = await provider.exchangeCode(
        callbackUrl,
        'test-verifier',
        'test-state',
        'test-nonce',
      );

      // Assert
      expect(result._tag).toBe('Ok');
      if (result._tag === 'Ok') {
        expect(result.value.userInfo.sub).toBe('google-sub-123');
        expect(result.value.userInfo.email).toBe('user@example.com');
        expect(result.value.userInfo.emailVerified).toBe(true);
        expect(result.value.userInfo.name).toBe('Test User');
        expect(result.value.userInfo.picture).toBe('https://example.com/pic.jpg');
        expect(result.value.providerAccessToken).toBe('mock-access-token');
      }
      expect(googleInstance.validateAuthorizationCode).toHaveBeenCalledWith(
        'auth-code-123',
        'test-verifier',
      );
    });

    it('should return error when code exchange fails', async () => {
      // Arrange
      googleInstance.validateAuthorizationCode.mockRejectedValue(
        new Error('Token endpoint error'),
      );
      const provider = createSocialProvider(TEST_CONFIG);

      // Act
      const result = await provider.exchangeCode(
        'http://localhost:3000/callback?code=bad-code&state=test-state',
        'test-verifier',
        'test-state',
        'test-nonce',
      );

      // Assert
      expect(result._tag).toBe('Err');
      if (result._tag === 'Err') {
        expect(result.error.code).toBe('SOCIAL_CODE_EXCHANGE_FAILED');
      }
    });

    it('should return error when code parameter is missing from callback URL', async () => {
      // Arrange
      const provider = createSocialProvider(TEST_CONFIG);

      // Act
      const result = await provider.exchangeCode(
        'http://localhost:3000/callback?state=test-state',
        'test-verifier',
        'test-state',
        'test-nonce',
      );

      // Assert
      expect(result._tag).toBe('Err');
      if (result._tag === 'Err') {
        expect(result.error.code).toBe('SOCIAL_CODE_EXCHANGE_FAILED');
      }
    });

    it('should fall back to ID token claims when userinfo fetch fails', async () => {
      // Arrange
      mockFetchFailure();
      const provider = createSocialProvider(TEST_CONFIG);

      // Act
      const result = await provider.exchangeCode(
        'http://localhost:3000/callback?code=auth-code-123&state=test-state',
        'test-verifier',
        'test-state',
        'test-nonce',
      );

      // Assert — still succeeds, using ID token claims only
      expect(result._tag).toBe('Ok');
      if (result._tag === 'Ok') {
        expect(result.value.userInfo.sub).toBe('google-sub-123');
      }
    });
  });
});

describe('generatePKCECodeVerifier', () => {
  beforeEach(() => {
    // WHY: Restore the arctic mock after vi.clearAllMocks() from sibling describe's beforeEach.
    vi.mocked(arctic.generateCodeVerifier).mockReturnValue('arctic-code-verifier');
  });

  it('should return a string', () => {
    // Act
    const verifier = generatePKCECodeVerifier();

    // Assert
    expect(typeof verifier).toBe('string');
    expect(verifier.length).toBeGreaterThan(0);
  });
});

describe('generateOAuthState', () => {
  beforeEach(() => {
    // WHY: Restore the arctic mock after vi.clearAllMocks() from sibling describe's beforeEach.
    vi.mocked(arctic.generateState).mockReturnValue('arctic-state');
  });

  it('should return a string', () => {
    // Act
    const state = generateOAuthState();

    // Assert
    expect(typeof state).toBe('string');
    expect(state.length).toBeGreaterThan(0);
  });
});

describe('generateOAuthNonce', () => {
  it('should return a string', () => {
    // Act — uses node:crypto randomBytes, not mocked
    const nonce = generateOAuthNonce();

    // Assert
    expect(typeof nonce).toBe('string');
    expect(nonce.length).toBeGreaterThan(0);
  });
});

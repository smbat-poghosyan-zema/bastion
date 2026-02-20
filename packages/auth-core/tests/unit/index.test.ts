import { describe, it, expect } from 'vitest';

import * as authCore from '../../src/index.js';

describe('auth-core', () => {
  it('should export all core factories and helpers from the package barrel', () => {
    expect(authCore.AUTH_CORE_VERSION).toBe('0.0.0');
    expect(typeof authCore.createKeyManager).toBe('function');
    expect(typeof authCore.createSessionStore).toBe('function');
    expect(typeof authCore.createPasswordService).toBe('function');
    expect(typeof authCore.createMFAService).toBe('function');
    expect(typeof authCore.createTokenService).toBe('function');
    expect(typeof authCore.generateES256KeyPair).toBe('function');
    expect(typeof authCore.generateRefreshToken).toBe('function');
  });
});

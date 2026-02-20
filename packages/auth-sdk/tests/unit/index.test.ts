import { describe, it, expect } from 'vitest';

import {
  createBastionClient,
  BastionApiError,
  bastionAuthPlugin,
  bastionAuthMiddleware,
} from '../../src/index.js';

describe('auth-sdk index exports', () => {
  it('should export createBastionClient when package is imported', () => {
    expect(createBastionClient).toBeDefined();
    expect(typeof createBastionClient).toBe('function');
  });

  it('should export BastionApiError when package is imported', () => {
    expect(BastionApiError).toBeDefined();
    expect(typeof BastionApiError).toBe('function');
  });

  it('should export bastionAuthPlugin when package is imported', () => {
    expect(bastionAuthPlugin).toBeDefined();
    expect(typeof bastionAuthPlugin).toBe('function');
  });

  it('should export bastionAuthMiddleware when package is imported', () => {
    expect(bastionAuthMiddleware).toBeDefined();
    expect(typeof bastionAuthMiddleware).toBe('function');
  });
});

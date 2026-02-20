import { describe, expect, it } from 'vitest';

import {
  AUTH_EVENTS_VERSION,
  createEventBus,
  createRetryHandler,
  deserializeEvent,
  serializeEvent,
} from '../../src/index.js';

describe('auth-events index', () => {
  it('should expose public API symbols when package is imported', () => {
    expect(AUTH_EVENTS_VERSION).toBe('0.0.0');
    expect(createEventBus).toBeTypeOf('function');
    expect(createRetryHandler).toBeTypeOf('function');
    expect(serializeEvent).toBeTypeOf('function');
    expect(deserializeEvent).toBeTypeOf('function');
  });
});

import { describe, it, expect } from 'vitest';

import { timestamps, tenantRef } from '../../src/schema/_shared.js';

describe('timestamps()', () => {
  it('should return createdAt and updatedAt column definitions', () => {
    const cols = timestamps();
    expect(cols).toHaveProperty('createdAt');
    expect(cols).toHaveProperty('updatedAt');
  });

  it('should return exactly two keys', () => {
    const cols = timestamps();
    expect(Object.keys(cols)).toHaveLength(2);
  });
});

describe('tenantRef()', () => {
  it('should return a tenantId column definition', () => {
    const cols = tenantRef();
    expect(cols).toHaveProperty('tenantId');
  });

  it('should return exactly one key', () => {
    const cols = tenantRef();
    expect(Object.keys(cols)).toHaveLength(1);
  });
});

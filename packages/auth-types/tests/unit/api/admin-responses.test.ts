import { describe, it, expect } from 'vitest';
import { z } from 'zod';

import { paginatedResponseSchema, singleItemResponseSchema } from '../../../src/index.js';

describe('paginatedResponseSchema', () => {
  const itemSchema = z.object({ id: z.string(), name: z.string() });
  const schema = paginatedResponseSchema(itemSchema);

  it('should accept valid paginated response', () => {
    const result = schema.safeParse({
      data: [{ id: '1', name: 'Item 1' }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(result.success).toBe(true);
  });

  it('should accept empty data array', () => {
    const result = schema.safeParse({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
    expect(result.success).toBe(true);
  });

  it('should reject invalid items', () => {
    const result = schema.safeParse({
      data: [{ id: '1' }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing pagination', () => {
    const result = schema.safeParse({ data: [] });
    expect(result.success).toBe(false);
  });
});

describe('singleItemResponseSchema', () => {
  const itemSchema = z.object({ id: z.string() });
  const schema = singleItemResponseSchema(itemSchema);

  it('should accept valid single-item response', () => {
    const result = schema.safeParse({ data: { id: '1' } });
    expect(result.success).toBe(true);
  });

  it('should reject invalid item', () => {
    const result = schema.safeParse({ data: { id: 123 } });
    expect(result.success).toBe(false);
  });

  it('should reject missing data', () => {
    const result = schema.safeParse({});
    expect(result.success).toBe(false);
  });
});

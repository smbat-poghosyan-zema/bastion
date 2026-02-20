import { z } from 'zod';

/**
 * Creates a paginated response schema wrapping the provided item schema.
 *
 * @param itemSchema - Zod schema for each item in the response
 * @returns A Zod schema for the paginated response
 */
export function paginatedResponseSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    data: z.array(itemSchema),
    pagination: z.object({
      page: z.number().int().positive(),
      limit: z.number().int().positive(),
      total: z.number().int().nonnegative(),
      totalPages: z.number().int().nonnegative(),
    }),
  });
}

/**
 * Creates a single-item response schema wrapping the provided item schema.
 *
 * @param itemSchema - Zod schema for the response item
 * @returns A Zod schema for the single-item response
 */
export function singleItemResponseSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    data: itemSchema,
  });
}

/** Pagination metadata in paginated responses. */
export interface PaginationMeta {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly totalPages: number;
}

/** A paginated response containing items of type T. */
export interface PaginatedResponse<T> {
  readonly data: readonly T[];
  readonly pagination: PaginationMeta;
}

/** A single-item response containing an item of type T. */
export interface SingleItemResponse<T> {
  readonly data: T;
}

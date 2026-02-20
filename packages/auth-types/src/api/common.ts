import { z } from 'zod';

/** Schema for pagination query parameters. */
export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

/** Schema for sort query parameters. */
export const sortSchema = z.object({
  sortBy: z.string().min(1).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

/** Schema for a UUID path parameter. */
export const idParamSchema = z.object({
  id: z.string().uuid(),
});

/** Schema for tenant identification header. */
export const tenantHeaderSchema = z.object({
  'x-tenant-id': z.string().uuid(),
});

/** Pagination query parameters. */
export type Pagination = z.infer<typeof paginationSchema>;

/** Sort query parameters. */
export type Sort = z.infer<typeof sortSchema>;

/** UUID path parameter. */
export type IdParam = z.infer<typeof idParamSchema>;

/** Tenant identification header. */
export type TenantHeader = z.infer<typeof tenantHeaderSchema>;

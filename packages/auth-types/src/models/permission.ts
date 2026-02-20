import { z } from 'zod';

/** Schema for a permission record. */
export const permissionSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(255),
  description: z.string().max(1024).default(''),
  resource: z.string().min(1).max(255),
  action: z.enum(['read', 'write', 'delete', 'manage']),
});

/** Schema for creating a new permission. */
export const createPermissionSchema = permissionSchema.omit({ id: true });

/** Schema for updating a permission. */
export const updatePermissionSchema = permissionSchema.omit({ id: true }).partial();

/** A validated permission record. */
export type Permission = z.infer<typeof permissionSchema>;

/** Input for creating a new permission. */
export type CreatePermission = z.infer<typeof createPermissionSchema>;

/** Input for updating a permission. */
export type UpdatePermission = z.infer<typeof updatePermissionSchema>;

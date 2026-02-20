import { z } from 'zod';

/** Schema for an audit log entry. */
export const auditLogSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  action: z.string().min(1).max(255),
  resource: z.string().min(1).max(255),
  resourceId: z.string().max(255).nullable(),
  outcome: z.enum(['success', 'failure']),
  metadata: z.record(z.string(), z.unknown()).default({}),
  ipAddress: z.string().min(1),
  userAgent: z.string().max(1024),
  timestamp: z.coerce.date(),
});

/** Schema for creating a new audit log entry. */
export const createAuditLogSchema = auditLogSchema.omit({ id: true });

/** A validated audit log entry. */
export type AuditLog = z.infer<typeof auditLogSchema>;

/** Input for creating a new audit log entry. */
export type CreateAuditLog = z.infer<typeof createAuditLogSchema>;

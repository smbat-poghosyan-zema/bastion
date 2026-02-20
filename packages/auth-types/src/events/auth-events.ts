import { z } from 'zod';

const baseEventSchema = z.object({
  id: z.string().uuid(),
  timestamp: z.coerce.date(),
  tenantId: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  ipAddress: z.string().min(1).optional(),
});

export const userSignedInEventSchema = baseEventSchema.extend({
  type: z.literal('user.signed_in'),
  payload: z.object({ sessionId: z.string().uuid() }),
});

export const userSignedUpEventSchema = baseEventSchema.extend({
  type: z.literal('user.signed_up'),
  payload: z.object({ email: z.string().email() }),
});

export const userSignedOutEventSchema = baseEventSchema.extend({
  type: z.literal('user.signed_out'),
  payload: z.object({ sessionId: z.string().uuid() }),
});

export const tokenRefreshedEventSchema = baseEventSchema.extend({
  type: z.literal('token.refreshed'),
  payload: z.object({ familyId: z.string().uuid() }),
});

export const tokenRevokedEventSchema = baseEventSchema.extend({
  type: z.literal('token.revoked'),
  payload: z.object({
    reason: z.enum(['rotation', 'logout', 'reuse_detected', 'admin', 'expired']),
  }),
});

export const mfaEnrolledEventSchema = baseEventSchema.extend({
  type: z.literal('mfa.enrolled'),
  payload: z.object({ method: z.enum(['totp', 'webauthn', 'backup_codes']) }),
});

export const mfaVerifiedEventSchema = baseEventSchema.extend({
  type: z.literal('mfa.verified'),
  payload: z.object({ method: z.enum(['totp', 'webauthn', 'backup_codes']) }),
});

export const passwordChangedEventSchema = baseEventSchema.extend({
  type: z.literal('password.changed'),
  payload: z.object({}),
});

export const passwordResetRequestedEventSchema = baseEventSchema.extend({
  type: z.literal('password.reset_requested'),
  payload: z.object({ email: z.string().email() }),
});

export const passwordResetCompletedEventSchema = baseEventSchema.extend({
  type: z.literal('password.reset_completed'),
  payload: z.object({}),
});

export const emailVerificationSentEventSchema = baseEventSchema.extend({
  type: z.literal('email.verification_sent'),
  payload: z.object({ email: z.string().email() }),
});

export const emailVerifiedEventSchema = baseEventSchema.extend({
  type: z.literal('email.verified'),
  payload: z.object({ email: z.string().email() }),
});

/** Discriminated union of all auth events. */
export const authEventSchema = z.discriminatedUnion('type', [
  userSignedInEventSchema,
  userSignedUpEventSchema,
  userSignedOutEventSchema,
  tokenRefreshedEventSchema,
  tokenRevokedEventSchema,
  mfaEnrolledEventSchema,
  mfaVerifiedEventSchema,
  passwordChangedEventSchema,
  passwordResetRequestedEventSchema,
  passwordResetCompletedEventSchema,
  emailVerificationSentEventSchema,
  emailVerifiedEventSchema,
]);

/** Any auth event. */
export type AuthEvent = z.infer<typeof authEventSchema>;

export type UserSignedInEvent = z.infer<typeof userSignedInEventSchema>;
export type UserSignedUpEvent = z.infer<typeof userSignedUpEventSchema>;
export type UserSignedOutEvent = z.infer<typeof userSignedOutEventSchema>;
export type TokenRefreshedEvent = z.infer<typeof tokenRefreshedEventSchema>;
export type TokenRevokedEvent = z.infer<typeof tokenRevokedEventSchema>;
export type MfaEnrolledEvent = z.infer<typeof mfaEnrolledEventSchema>;
export type MfaVerifiedEvent = z.infer<typeof mfaVerifiedEventSchema>;
export type PasswordChangedEvent = z.infer<typeof passwordChangedEventSchema>;
export type PasswordResetRequestedEvent = z.infer<typeof passwordResetRequestedEventSchema>;
export type PasswordResetCompletedEvent = z.infer<typeof passwordResetCompletedEventSchema>;
export type EmailVerificationSentEvent = z.infer<typeof emailVerificationSentEventSchema>;
export type EmailVerifiedEvent = z.infer<typeof emailVerifiedEventSchema>;

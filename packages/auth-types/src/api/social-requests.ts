import { z } from 'zod';

import { socialProviderSchema } from '../models/federated-identity.js';

/** Schema for initiating a social authorization flow. */
export const socialAuthorizeRequestSchema = z.object({
  provider: socialProviderSchema,
  redirectUri: z.string().url().optional(),
});

/** Schema for the OAuth callback query parameters. */
export const socialCallbackQuerySchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

/** Schema for exchanging a social auth ticket for tokens. */
export const socialExchangeTicketRequestSchema = z.object({
  ticket: z.string().min(1),
});

/** Schema for the social authorize response. */
export const socialAuthorizeResponseSchema = z.object({
  redirectUrl: z.string().url(),
});

/** Schema for a linked social account in list responses. */
export const linkedSocialAccountSchema = z.object({
  id: z.string().uuid(),
  provider: socialProviderSchema,
  providerEmail: z.string().email().nullable(),
  createdAt: z.coerce.date(),
  lastUsedAt: z.coerce.date().nullable(),
});

/** Schema for the linked accounts list response. */
export const linkedAccountsResponseSchema = z.object({
  accounts: z.array(linkedSocialAccountSchema),
});

/** Social authorization request body. */
export type SocialAuthorizeRequest = z.infer<typeof socialAuthorizeRequestSchema>;

/** OAuth callback query parameters. */
export type SocialCallbackQuery = z.infer<typeof socialCallbackQuerySchema>;

/** Ticket exchange request body. */
export type SocialExchangeTicketRequest = z.infer<typeof socialExchangeTicketRequestSchema>;

/** Social authorize response. */
export type SocialAuthorizeResponse = z.infer<typeof socialAuthorizeResponseSchema>;

/** A linked social account record. */
export type LinkedSocialAccount = z.infer<typeof linkedSocialAccountSchema>;

/** Linked accounts list response. */
export type LinkedAccountsResponse = z.infer<typeof linkedAccountsResponseSchema>;

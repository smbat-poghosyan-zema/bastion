/* c8 ignore file */
/** Minimal authenticated principal shape attached to incoming requests. */
export interface AuthenticatedUser {
  readonly sub: string;
  readonly scopes: ReadonlyArray<string>;
  readonly tenantId?: string;
}

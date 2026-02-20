# PromptBook-SocialAuth.md — Social Sign-In via Logto OIDC Federation

> **Purpose:** Add social sign-in (Google via Logto) to Bastion, including backend OIDC flows,
> frontend components, account linking UI, and end-to-end browser testing.
>
> Executed by `scripts/run-promptbook-social-auth.sh`.
>
> **Section 1 (Steps 1-7):** Verify + Fix prompts — code was pre-generated and needs validation.
> **Section 2 (Steps 8-12):** Test prompts — browser-based QA via Chrome extension.

---

## Architecture Overview

Social sign-in uses Logto (already deployed, ADR-0001) as an OIDC federation broker.
The flow:

1. UI calls `POST /api/v1/auth/social/authorize` with `{ provider: "google" }`
2. Auth-server generates PKCE + nonce, stores OAuth state in Valkey (10min TTL, single-use)
3. Auth-server returns a Logto authorization URL with `direct_sign_in=social:google`
4. Browser redirects to Logto → Google → Logto → callback URL
5. Auth-server callback exchanges code for tokens via OIDC, finds/creates/links user
6. Auth-server stores tokens under a single-use ticket in Valkey (5min TTL)
7. Auth-server redirects browser to UI with `?ticket=<ticket>`
8. UI calls `POST /api/v1/auth/social/exchange-ticket` to get access + refresh tokens

Key design decisions (see `docs/adr/0007-social-sign-in-via-logto.md`):
- Ticket-based exchange: tokens never appear in URL query parameters
- PKCE S256 + GETDEL: single-use state/ticket consumption prevents replay
- Auto-link by verified email: existing users linked by matching provider email
- Provider adapter pattern: adding new providers is a config change, not architectural

---

## Section 1: Verify & Fix Steps

> These steps verify pre-generated code. The agent MUST read existing files first,
> check correctness, fix bugs, add missing tests, and ensure all validations pass.

---

### Step 1: Verify Auth-Types — Social Auth Schemas & Federated Identity Model

**Goal:** Verify that `@bastion/auth-types` has correct Zod schemas for social auth requests/responses and the federated identity model.

**Files to verify:**
- `packages/auth-types/src/models/federated-identity.ts`
- `packages/auth-types/src/api/social-requests.ts`
- `packages/auth-types/src/constants.ts`
- Barrel exports in `models/index.ts`, `api/index.ts`, `src/index.ts`

```
Read AGENTS.md fully. You are the Core Agent.

TASK: Verify the social auth type definitions in @bastion/auth-types are correct
and complete. Code was pre-generated — check it, fix bugs, and add missing tests.

VERIFY:
1. Read packages/auth-types/src/models/federated-identity.ts:
   - SUPPORTED_SOCIAL_PROVIDERS should be ['google'] as const
   - socialProviderSchema: z.enum(SUPPORTED_SOCIAL_PROVIDERS)
   - federatedIdentitySchema: id (uuid), userId (uuid), tenantId (uuid),
     provider (socialProviderSchema), providerSubjectId (string 1-255),
     providerEmail (email nullable), providerDisplayName (string nullable),
     providerAvatarUrl (url nullable), metadata (record default {}),
     lastUsedAt (date nullable), createdAt, updatedAt
   - createFederatedIdentitySchema, updateFederatedIdentitySchema derived properly
   - Type exports: SocialProvider, FederatedIdentity, CreateFederatedIdentity, etc.

2. Read packages/auth-types/src/api/social-requests.ts:
   - socialAuthorizeRequestSchema: { provider: socialProviderSchema, redirectUri?: url }
   - socialCallbackQuerySchema: { code: string, state: string }
   - socialExchangeTicketRequestSchema: { ticket: string min(1) }
   - socialAuthorizeResponseSchema: { redirectUrl: url }
   - linkedSocialAccountSchema: { id: uuid, provider, providerEmail (email nullable),
     createdAt (coerce date), lastUsedAt (coerce date nullable) }
   - linkedAccountsResponseSchema: { accounts: array of linkedSocialAccountSchema }
   - All types exported: SocialAuthorizeRequest, SocialCallbackQuery, etc.

3. Read packages/auth-types/src/constants.ts:
   - OAUTH_STATE_TTL_SECONDS = 600 (10 minutes)
   - SOCIAL_AUTH_TICKET_TTL_SECONDS = 300 (5 minutes)

4. Verify barrel exports in models/index.ts, api/index.ts, src/index.ts include all
   new schemas and types.

FIX: If any schema is missing, malformed, or not properly exported, fix it.
     If types don't match the architecture overview, align them.

5. Add/verify tests in packages/auth-types/tests/:
   - socialProviderSchema accepts "google", rejects "facebook"
   - socialAuthorizeRequestSchema validates correctly
   - linkedSocialAccountSchema handles nullable providerEmail
   - federatedIdentitySchema validates all required fields

VALIDATION:
pnpm --filter @bastion/auth-types test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
```

---

### Step 2: Verify Auth-DB — Federated Identities Table & Queries

**Goal:** Verify the `federated_identities` Drizzle table, migration, and query functions.

**Files to verify:**
- `packages/auth-db/src/schema/federated-identities.ts`
- `packages/auth-db/src/queries/federated-identity-queries.ts`
- `packages/auth-db/drizzle/migrations/0004_add_federated_identities.sql`
- Barrel exports

```
Read AGENTS.md fully. You are the DB Agent.

TASK: Verify the federated_identities table schema, queries, and migration are correct.

VERIFY:
1. Read packages/auth-db/src/schema/federated-identities.ts:
   - socialProviderEnum pgEnum with ['google']
   - federatedIdentities pgTable with columns: id (uuid pk), userId (FK to users),
     tenantId (FK to tenants cascade), provider (enum), providerSubjectId (varchar 255),
     providerEmail (varchar 255 nullable), providerDisplayName (varchar 255 nullable),
     providerAvatarUrl (varchar 2048 nullable), metadata (jsonb default {}),
     lastUsedAt (timestamp nullable), ...timestamps()
   - Unique index on (tenantId, provider, providerSubjectId)
   - Index on (tenantId, providerEmail)
   - Index on (userId)

2. Read packages/auth-db/src/queries/federated-identity-queries.ts:
   - findByProviderSubject(db, tenantId, provider, providerSubjectId) → returns first match
   - findByEmail(db, tenantId, provider, email) → finds by provider email
   - findByUser(db, userId) → all identities for a user
   - insertFederatedIdentity(db, data) → insert and return
   - updateFederatedIdentity(db, id, data) → update lastUsedAt etc.
   - deleteFederatedIdentity(db, id, userId) → delete with ownership check
   All queries must use Drizzle ORM (no raw SQL). All have JSDoc.

3. Read packages/auth-db/drizzle/migrations/0004_add_federated_identities.sql:
   - CREATE TABLE with all columns
   - UNIQUE INDEX on (tenant_id, provider, provider_subject_id)
   - RLS policies: tenant isolation via app.tenant_id setting
   - All proper types (uuid, varchar, timestamptz)

4. Verify barrel exports in schema/index.ts, queries/index.ts, src/index.ts.

FIX: Any missing columns, wrong FK references, missing indexes, or broken queries.

5. Add/verify unit tests:
   - Verify the schema exports are defined (table, enum, indexes)
   - Verify query functions accept correct parameters
   - If integration tests exist, ensure they test CRUD operations

VALIDATION:
pnpm --filter @bastion/auth-db test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
```

---

### Step 3: Verify Auth-Core — OIDC Client & OAuth State Manager

**Goal:** Verify the OIDC client wrapper and Valkey-backed state manager work correctly.

**Files to verify:**
- `packages/auth-core/src/oauth/oidc-client.ts`
- `packages/auth-core/src/oauth/state-manager.ts`
- `packages/auth-core/src/oauth/index.ts`

```
Read AGENTS.md fully. You are the Core Agent.

TASK: Verify the OIDC client and OAuth state manager implementations.

VERIFY:
1. Read packages/auth-core/src/oauth/oidc-client.ts:
   - OIDCClientConfig: { issuerUrl, clientId, clientSecret, redirectUri }
   - OIDCClient interface: buildAuthorizationUrl(provider, codeVerifier, state, nonce),
     exchangeCode(redirectUri, codeVerifier)
   - createOIDCClient factory function
   - Uses openid-client v6.x (discovery(), buildAuthorizationUrl(), authorizationCodeGrant())
   - Lazy discovery: configuration fetched on first use, cached
   - PKCE S256 with code_verifier
   - direct_sign_in parameter for Logto (social:google)
   - Proper import ordering: @bastion/auth-types before openid-client

2. Read packages/auth-core/src/oauth/state-manager.ts:
   - OAuthStateManagerConfig: { valkey (Redis), keyPrefix, ttlSeconds }
   - OAuthState: { codeVerifier, nonce, provider, tenantId, redirectUri? }
   - OAuthStateManager interface: storeState(state) → stateKey, consumeState(stateKey) → state|null
   - createOAuthStateManager factory
   - storeState: generates UUID key, JSON serializes, SET EX ttl
   - consumeState: uses GETDEL for atomic single-use consumption
   - Key format: {prefix}oauth-state:{uuid}

3. Verify the barrel export in packages/auth-core/src/oauth/index.ts and
   packages/auth-core/src/index.ts.

FIX: Any issues with:
   - openid-client v6 API usage (v6 has different API than v5)
   - PKCE code_challenge_method must be 'S256'
   - GETDEL must be used (not GET+DEL separately)
   - Error handling (discovery failure, code exchange failure)

4. Add/verify tests:
   - OAuthStateManager: store/consume round-trip succeeds
   - OAuthStateManager: consume returns null for non-existent key
   - OAuthStateManager: consumed state cannot be consumed twice (single-use)
   - OIDCClient: buildAuthorizationUrl includes correct query params
   - OIDCClient: handles discovery failure gracefully

VALIDATION:
pnpm --filter @bastion/auth-core test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
```

---

### Step 4: Verify Auth-Server — Social Auth Service, Routes & Wiring

**Goal:** Verify the social auth service, Fastify routes, and server wiring.

**Files to verify:**
- `apps/auth-server/src/config/index.ts` (socialAuth section)
- `apps/auth-server/src/services/social-auth-service.ts`
- `apps/auth-server/src/routes/social-auth.ts`
- `apps/auth-server/src/server.ts` (wiring)
- `.env.example` (social auth vars)

```
Read AGENTS.md fully. You are the API Agent.

TASK: Verify the auth-server social auth service, routes, and configuration.

VERIFY:
1. Read apps/auth-server/src/config/index.ts:
   - rawEnvSchema has: SOCIAL_AUTH_CALLBACK_URL, SOCIAL_AUTH_UI_REDIRECT_URL,
     SOCIAL_AUTH_ENABLED (boolean)
   - AppConfig interface has socialAuth: { enabled, callbackUrl, uiRedirectUrl }
   - toAppConfig maps them correctly

2. Read apps/auth-server/src/services/social-auth-service.ts:
   - SocialAuthServiceDeps: db, oidcClient, stateManager, tokenService, sessionStore,
     valkey, config, authzClient?
   - SocialAuthService interface: initiateAuthorize, handleCallback, exchangeTicket,
     listLinkedAccounts, unlinkAccount
   - createSocialAuthService factory
   - initiateAuthorize: generates PKCE (crypto.randomBytes), nonce, stores state, builds URL
   - handleCallback: consumes state (GETDEL), exchanges code via OIDC,
     finds/creates/links user (3-tier: existing identity → auto-link email → new user),
     stores ticket in Valkey, returns redirect URL with ?ticket=xxx
   - exchangeTicket: GETDEL ticket from Valkey, returns parsed token response
   - listLinkedAccounts: queries federated_identities by userId
   - unlinkAccount: validates ownership, checks user has alternative auth (password or
     other social identity), deletes if safe
   - All errors use BastionError hierarchy (AuthenticationError, NotFoundError, etc.)

3. Read apps/auth-server/src/routes/social-auth.ts:
   - POST /api/v1/auth/social/authorize — public, requires x-tenant-id
   - GET /api/v1/auth/social/callback — public, browser redirect
   - POST /api/v1/auth/social/exchange-ticket — public
   - GET /api/v1/auth/social/accounts — authenticated (requireAuth)
   - DELETE /api/v1/auth/social/accounts/:id — authenticated
   - Correct response codes, proper error handling

4. Read apps/auth-server/src/server.ts:
   - socialAuthService in CreateAppOptions and ResolvedServices
   - In resolveServices: when config.socialAuth.enabled && valkey exists, creates
     OIDCClient, OAuthStateManager, SocialAuthService
   - Routes registered conditionally

5. Check .env.example has social auth section.

FIX:
   - Fastify reply.redirect() must NOT pass status code as first arg (Fastify v4 type issue)
   - Callback route must reconstruct full URL for OIDC validation
   - No unused imports or variables
   - All Zod schemas used for request validation

6. Verify tests exist and pass:
   - apps/auth-server/tests/unit/services/social-auth-service.test.ts (all 5 methods)
   - apps/auth-server/tests/unit/routes/social-auth.test.ts (all 5 routes)
   - apps/auth-server/tests/security/social-auth-security.test.ts
     (state replay, ticket security, provider validation, tenant isolation)

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
```

---

### Step 5: Verify Bastion-UI — Social Sign-In Button & Callback Page

**Goal:** Verify the Google sign-in button, callback page, API methods, and auth store.

**Files to verify:**
- `apps/bastion-ui/src/components/forms/social-sign-in-button.tsx`
- `apps/bastion-ui/src/pages/auth/social-callback.tsx`
- `apps/bastion-ui/src/services/auth-api.ts` (social methods)
- `apps/bastion-ui/src/stores/auth-store.ts` (completeSocialSignIn)
- `apps/bastion-ui/src/components/forms/sign-in-form.tsx` (social button integration)
- `apps/bastion-ui/src/app.tsx` (/auth/social/complete route)
- `apps/bastion-ui/src/tests/mocks/handlers.ts` (social auth handlers)

```
Read AGENTS.md fully. You are the UI Agent.

TASK: Verify the bastion-ui social sign-in components and callback page.

VERIFY:
1. Read apps/bastion-ui/src/components/forms/social-sign-in-button.tsx:
   - Accepts provider (SocialProvider), label? (string), disabled? (boolean)
   - Shows Google SVG icon, loading spinner when clicked
   - Calls authApi.socialAuthorize({ provider }) on click
   - Redirects browser via window.location.href = redirectUrl
   - Error handling: shows toast on failure, re-enables button
   - data-testid="social-sign-in-{provider}"
   - Import ordering: external packages, then type imports, then local imports

2. Read apps/bastion-ui/src/pages/auth/social-callback.tsx:
   - Reads 'ticket' from URL search params
   - Uses exchangedRef to prevent double-execution in React StrictMode
   - Calls completeSocialSignIn(ticket), fetchUser, fetchAvailableTenants, checkPlatformAdmin
   - Navigates to /admin/dashboard on success
   - Shows error state with "Back to sign in" link on failure
   - Loading state while processing

3. Read apps/bastion-ui/src/services/auth-api.ts (bottom):
   - socialAuthorize(body) → POST /social/authorize, skipAuth: true
   - exchangeSocialTicket(ticket) → POST /social/exchange-ticket, skipAuth: true
   - listSocialAccounts() → GET /social/accounts (authenticated)
   - unlinkSocialAccount(id) → DELETE /social/accounts/{id} (authenticated)

4. Read apps/bastion-ui/src/stores/auth-store.ts:
   - completeSocialSignIn(ticket) action: calls exchangeSocialTicket, storeTokens,
     fetchUser, fetchAvailableTenants, checkPlatformAdmin

5. Read apps/bastion-ui/src/components/forms/sign-in-form.tsx:
   - Has "or continue with" divider below the password form
   - SocialSignInButton for google, disabled when form is submitting

6. Read apps/bastion-ui/src/app.tsx:
   - Route /auth/social/complete → SocialCallbackPage in AuthLayout

7. Read apps/bastion-ui/src/tests/mocks/handlers.ts:
   - Social auth handlers (authorize, exchange-ticket, list, unlink) inside handlers array

FIX: Import ordering, JSX types, any missing error handling.

8. Verify tests exist and pass:
   - tests/unit/components/social-sign-in-button.test.tsx (render, click, loading, error, disabled)
   - tests/unit/pages/social-callback.test.tsx (ticket exchange, redirect, error, missing ticket)

VALIDATION:
pnpm --filter @bastion/bastion-ui test && pnpm --filter @bastion/bastion-ui build && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
```

---

### Step 6: Verify Bastion-UI — Account Linking Settings Page

**Goal:** Verify the Connected Accounts settings page with link/unlink functionality.

**Files to verify:**
- `apps/bastion-ui/src/pages/admin/settings/social-accounts.tsx`
- `apps/bastion-ui/src/components/layout/settings-layout.tsx`
- `apps/bastion-ui/src/components/layout/sidebar.tsx` (settings nav)
- `apps/bastion-ui/src/app.tsx` (settings routes)

```
Read AGENTS.md fully. You are the UI Agent.

TASK: Verify the account linking settings page and settings navigation.

VERIFY:
1. Read apps/bastion-ui/src/pages/admin/settings/social-accounts.tsx:
   - Uses useQuery to fetch authApi.listSocialAccounts()
   - Displays linked accounts with: provider icon, name, email, dates, "Connected" badge
   - Disconnect button wrapped in ConfirmDialog (destructive variant)
   - handleUnlink: calls unlinkSocialAccount, invalidates query, shows toast
   - Shows "Connect Google account" button when google is not linked
   - handleConnect: calls socialAuthorize, redirects browser
   - Loading state, empty state handling
   - data-testid attributes for testing

2. Read apps/bastion-ui/src/components/layout/settings-layout.tsx:
   - Tab navigation with NavLink for MFA and Connected Accounts
   - Active tab uses border-primary styling
   - Renders Outlet for child routes
   - data-testid="settings-tabs"

3. Read apps/bastion-ui/src/app.tsx:
   - Settings routes nested under SettingsLayout:
     /admin/settings → redirects to /admin/settings/mfa
     /admin/settings/mfa → MfaSettingsPage
     /admin/settings/social → SocialAccountsPage

4. Read apps/bastion-ui/src/components/layout/sidebar.tsx:
   - Settings nav item points to /admin/settings (not /admin/settings/mfa)

FIX: Any styling issues, missing error handling, broken navigation.

5. Verify tests exist and pass:
   - tests/unit/pages/social-accounts.test.tsx:
     Loading spinner, page header, linked account display, Connected badge,
     Disconnect button, confirmation dialog, unlink success/error,
     Connect button when no accounts, formatted dates

VALIDATION:
pnpm --filter @bastion/bastion-ui test && pnpm --filter @bastion/bastion-ui build && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
```

---

### Step 7: Verify ADR, OpenAPI Spec & Full Regression

**Goal:** Verify the ADR document, OpenAPI spec updates, and run full monorepo validation.

**Files to verify:**
- `docs/adr/0007-social-sign-in-via-logto.md`
- `packages/openapi-spec/spec.yaml` (Social Auth tag + endpoints + schemas)

```
Read AGENTS.md fully. You are the Ops Agent.

TASK: Verify documentation and run full monorepo validation.

VERIFY:
1. Read docs/adr/0007-social-sign-in-via-logto.md:
   - Status: Accepted
   - Context explains the need for social sign-in and lists 3 options
   - Decision: Logto as OIDC federation broker
   - Key design decisions: ticket-based exchange, PKCE S256, single-use state,
     auto-link by verified email, federated identities table, provider adapter pattern
   - Consequences: easier (add providers, platform-wide creds, OIDC compliance)
     and harder (Logto dependency, direct_sign_in is Logto-specific)

2. Read packages/openapi-spec/spec.yaml:
   - "Social Auth" tag defined in tags section
   - 5 paths:
     POST /auth/social/authorize (public, requires x-tenant-id)
     GET /auth/social/callback (public, returns 302)
     POST /auth/social/exchange-ticket (public, returns TokenResponse)
     GET /auth/social/accounts (authenticated, returns LinkedAccountsResponse)
     DELETE /auth/social/accounts/{accountId} (authenticated)
   - Schemas: SocialProvider (enum google), SocialAuthorizeRequest,
     SocialAuthorizeResponse, SocialExchangeTicketRequest,
     LinkedSocialAccount, LinkedAccountsResponse
   - Schemas match the Zod definitions in auth-types

FIX: Any missing endpoints, wrong response codes, mismatched schemas.

3. Full monorepo validation:

pnpm test
pnpm typecheck
pnpm lint

All must pass with zero errors. Report total test count.

4. Verify all packages build:
pnpm build

5. If the OpenAPI spec has a validate script, run it:
pnpm --filter @bastion/openapi-spec validate (if it exists)

DONE WHEN: All tests pass, zero type errors, zero lint errors, spec is valid.
```

---

## Section 2: Browser Tests

> Each test uses Claude's Chrome extension to interact with the Bastion UI.
> The auth-server must be running at http://localhost:3000.
> The bastion-ui must be running at http://localhost:5173.
> Run `scripts/start-services.sh` before executing test steps.

---

### Step 8: Test — Social Sign-In Button Renders on Login Page

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: The sign-in page shows a Google social sign-in button below the password form.

STEPS:
1. Navigate to http://localhost:5173/sign-in
   → VERIFY: Sign-in form is visible with email and password fields

2. Scroll down or look below the sign-in form
   → VERIFY: An "or continue with" divider text is visible
   → VERIFY: A "Continue with Google" button is visible below the divider
   → VERIFY: The button has a Google icon (colored SVG logo)
   → VERIFY: The button is not disabled (unless the form is submitting)

3. Take a screenshot of the sign-in page showing both the form and the Google button

4. Check the HTML structure:
   → VERIFY: The button has data-testid="social-sign-in-google"
   → VERIFY: The button has type="button" (not type="submit")

IF ANY STEP FAILS:
1. Take a screenshot and describe what you see
2. Read apps/bastion-ui/src/components/forms/sign-in-form.tsx
3. Read apps/bastion-ui/src/components/forms/social-sign-in-button.tsx
4. Fix any rendering issues (missing import, wrong component placement, CSS issues)
5. Run: pnpm --filter @bastion/bastion-ui build && pnpm lint
6. Re-test

DONE WHEN: Sign-in page shows the Google button with proper styling below the form.
```

---

### Step 9: Test — Settings Tab Navigation Works

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Settings page has tab navigation between MFA and Connected Accounts.

PRECONDITION: Sign in first. Use any existing test account or sign up.

STEPS:
1. Sign in to the application (navigate to /sign-in, enter credentials)
   → VERIFY: Dashboard loads

2. Click "Settings" in the sidebar navigation
   → VERIFY: Redirected to /admin/settings/mfa (MFA settings page)
   → VERIFY: Tab navigation is visible with "MFA" and "Connected Accounts" tabs
   → VERIFY: "MFA" tab is active/highlighted

3. Click the "Connected Accounts" tab
   → VERIFY: URL changes to /admin/settings/social
   → VERIFY: "Connected Accounts" tab is now active/highlighted
   → VERIFY: Page shows "Connected Accounts" heading
   → VERIFY: Page shows either linked accounts or a "Connect Google account" button

4. Click the "MFA" tab
   → VERIFY: URL changes back to /admin/settings/mfa
   → VERIFY: MFA settings page loads correctly
   → VERIFY: "MFA" tab is active again

5. Navigate directly to http://localhost:5173/admin/settings
   → VERIFY: Redirects to /admin/settings/mfa (default tab)

IF ANY STEP FAILS:
1. Take a screenshot
2. Read apps/bastion-ui/src/components/layout/settings-layout.tsx
3. Read apps/bastion-ui/src/app.tsx (settings route configuration)
4. Fix routing, NavLink active class, or layout issues
5. Run: pnpm --filter @bastion/bastion-ui build && pnpm lint
6. Re-test

DONE WHEN: Settings tabs navigate correctly between MFA and Connected Accounts.
```

---

### Step 10: Test — Connected Accounts Page Displays Correctly

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Connected Accounts page shows correct content based on user's linked accounts.

PRECONDITION: Signed in.

STEPS:
1. Navigate to http://localhost:5173/admin/settings/social
   → VERIFY: Page loads without errors
   → VERIFY: "Connected Accounts" heading is visible
   → VERIFY: "Manage your linked social sign-in providers." description is visible

2. Check the page content for ONE of these states:

   STATE A — No accounts linked (most likely for a password-only user):
   → VERIFY: "Available providers" card is shown
   → VERIFY: "Connect Google account" button is visible with Google icon
   → VERIFY: The button has data-testid="connect-google"

   STATE B — Google account is linked:
   → VERIFY: "Linked accounts" card is shown
   → VERIFY: Google entry shows: Google icon, "Google" label, email, "Connected" badge
   → VERIFY: "Disconnect" button is visible with data-testid="unlink-google"
   → VERIFY: Date information shows (Connected date, Last used date)

3. If in STATE A, click "Connect Google account":
   → VERIFY: Browser attempts to redirect (may fail without real Logto, but the redirect
     attempt confirms the API call works)

4. If in STATE B, click "Disconnect" on the Google account:
   → VERIFY: Confirmation dialog appears: "Disconnect Google?"
   → VERIFY: Dialog warns about needing another sign-in method
   → VERIFY: Click "Cancel" to dismiss (don't actually disconnect)

IF ANY STEP FAILS:
1. Take a screenshot
2. Check console for API errors (401 = auth issue, 404 = route not registered)
3. Read apps/bastion-ui/src/pages/admin/settings/social-accounts.tsx
4. Read apps/auth-server/src/routes/social-auth.ts
5. Fix the issue
6. Run: pnpm typecheck && pnpm lint
7. Restart services if backend changed, re-test

DONE WHEN: Connected Accounts page loads and displays correct content for the user's state.
```

---

### Step 11: Test — Social Auth API Endpoints Respond Correctly

```
You are the QA Agent. Use your browser tool AND command-line curl to test API endpoints.
Base URL: http://localhost:3000

Read AGENTS.md before starting.

TEST CASE: All 5 social auth API endpoints respond correctly.

PRECONDITION: auth-server running at http://localhost:3000. Have a valid access token
(sign in via the UI and extract the token from browser devtools → Application → Local Storage).

STEPS:
1. Test POST /api/v1/auth/social/authorize:
   curl -X POST http://localhost:3000/api/v1/auth/social/authorize \
     -H "Content-Type: application/json" \
     -H "x-tenant-id: <tenant-id>" \
     -d '{"provider":"google"}'
   → VERIFY: Returns 200 with { "redirectUrl": "https://..." } containing Logto URL
   → VERIFY: redirectUrl contains "direct_sign_in=social%3Agoogle"

2. Test POST /api/v1/auth/social/authorize with invalid provider:
   curl -X POST http://localhost:3000/api/v1/auth/social/authorize \
     -H "Content-Type: application/json" \
     -H "x-tenant-id: <tenant-id>" \
     -d '{"provider":"facebook"}'
   → VERIFY: Returns 400 (validation error — facebook is not a valid provider)

3. Test POST /api/v1/auth/social/exchange-ticket with invalid ticket:
   curl -X POST http://localhost:3000/api/v1/auth/social/exchange-ticket \
     -H "Content-Type: application/json" \
     -d '{"ticket":"nonexistent-ticket"}'
   → VERIFY: Returns 401 with error code AUTH_INVALID_SOCIAL_TICKET or similar

4. Test GET /api/v1/auth/social/accounts (authenticated):
   curl http://localhost:3000/api/v1/auth/social/accounts \
     -H "Authorization: Bearer <access-token>"
   → VERIFY: Returns 200 with { "accounts": [...] } (may be empty array)

5. Test GET /api/v1/auth/social/accounts (unauthenticated):
   curl http://localhost:3000/api/v1/auth/social/accounts
   → VERIFY: Returns 401

IF ANY STEP FAILS:
1. Check auth-server logs for the request
2. If route returns 404: check route registration in server.ts
3. If route returns 500: check service implementation
4. If social auth is disabled: check SOCIAL_AUTH_ENABLED env var
5. Fix code, restart server, re-test

NOTE: Steps 1-3 require the auth-server to have social auth enabled AND Logto configured.
If Logto is not running, Step 1 may fail with a connection error — that's expected.
The important thing is the route exists and responds (not 404).

DONE WHEN: All 5 endpoints respond with correct status codes and response shapes.
```

---

### Step 12: Test — Full Social Auth Journey Regression

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Complete end-to-end regression of all social auth UI features.

STEPS:
1. SIGN IN: Navigate to /sign-in
   → VERIFY: Form loads with email, password, AND "Continue with Google" button
   → VERIFY: "or continue with" divider text is visible

2. Sign in with an existing account (or sign up first)
   → VERIFY: Dashboard loads

3. NAVIGATE TO SETTINGS: Click "Settings" in sidebar
   → VERIFY: Settings page loads with tab navigation (MFA / Connected Accounts)

4. CLICK CONNECTED ACCOUNTS TAB:
   → VERIFY: URL = /admin/settings/social
   → VERIFY: Page shows Connected Accounts content

5. CHECK CONTENT:
   → VERIFY: Either "Connect Google account" button OR linked Google account card
   → VERIFY: No console errors, no broken UI elements

6. IF "Connect Google" button visible: Click it
   → VERIFY: Browser attempts redirect (API call succeeds even if redirect fails without Logto)
   → Navigate back to /admin/settings/social

7. CLICK MFA TAB:
   → VERIFY: MFA settings page loads correctly
   → VERIFY: Settings tabs still work after navigation

8. NAVIGATE BACK TO CONNECTED ACCOUNTS:
   → VERIFY: Page loads correctly (no stale cache issues)

9. SIGN OUT AND CHECK:
   → VERIFY: Sign-out works, redirect to /sign-in
   → VERIFY: Google sign-in button still visible on the sign-in page
   → VERIFY: Cannot access /admin/settings/social when logged out

10. SIGN BACK IN:
    → VERIFY: Dashboard loads
    → VERIFY: Settings → Connected Accounts still works

IF ANY STEP FAILS:
1. Take a screenshot and note which step failed
2. Check both frontend (bastion-ui) and backend (auth-server) logs
3. Identify root cause
4. Fix it
5. Run: pnpm typecheck && pnpm lint
6. Restart services if backend changed
7. Resume from the failed step

DONE WHEN: All 10 steps pass. Social auth UI integration is verified.
```

---

## Appendix: Running This PromptBook

```bash
# Start all services first
./scripts/start-services.sh

# Run all steps (verify+fix first, then tests)
./scripts/run-promptbook-social-auth.sh

# Run only verify+fix prompts (Steps 1-7)
./scripts/run-promptbook-social-auth.sh --verify-only

# Run only test prompts (Steps 8-12) — services must be running
./scripts/run-promptbook-social-auth.sh --tests-only

# Run a single step
./scripts/run-promptbook-social-auth.sh --step 3

# Check current status
./scripts/run-promptbook-social-auth.sh --status

# Reset all state and start fresh
./scripts/run-promptbook-social-auth.sh --reset

# Retry failed steps
./scripts/run-promptbook-social-auth.sh --retry
```

# PromptBook-TenantAdmin.md — Tenant Admin Self-Registration & Isolation

> **Purpose:** Add a public tenant registration endpoint, redesign the sign-up page as an organization
> onboarding flow, harden tenant admin permission isolation, and polish the Getting Started wizard
> for new tenant admins.
>
> Executed by `scripts/run-promptbook-tenant-admin.sh`.
>
> **Section 1 (Steps 1-5):** Build prompts — backend endpoint, UI redesign, isolation tests, onboarding polish, regression fix.
> **Section 2 (Steps 6-11):** Test prompts — browser-based QA via Chrome extension.

---

## Section 1: Build Steps

---

### Step 1: Backend — Register Tenant Endpoint

**Goal:** Add `POST /api/v1/auth/register-tenant` as a public endpoint that atomically creates a new tenant, user account, admin permissions, and issues tokens in one request.

**Why:** Currently, creating a tenant requires platform admin access via the admin panel. New organizations have no way to self-serve. This endpoint enables self-registration: a person provides their org name, email, and password, and gets a fully functional tenant with themselves as admin. This does NOT grant `system:platform` admin (that requires explicit promotion).

```
Read AGENTS.md fully. You are the API Agent adding the register-tenant endpoint to @bastion/auth-server.

CONTEXT:
Currently, tenant creation requires platform admin permissions (system:platform → can_manage_tenants).
There is no public self-service registration for new organizations. We need a single atomic endpoint
that creates a tenant + user + credentials + OpenFGA admin tuples + tokens in one transaction.

The auth-server already has:
- signUp flow in apps/auth-server/src/services/auth-service.ts (pattern reference)
- insertTenant, findTenantBySlug in packages/auth-db/src/queries/tenant-queries.ts
- insertUser, findUserByEmail in packages/auth-db/src/queries/user-queries.ts
- insertCredential in packages/auth-db/src/queries/credential-queries.ts
- passwordService.hashPassword for Argon2id hashing
- authzClient.writeTuple for OpenFGA permission grants
- issueTokens for creating access + refresh tokens
- insertAuditLog for audit trail

REFERENCE FILES (read ALL of these first):
- apps/auth-server/src/services/auth-service.ts — signUp flow, issueTokens, AuthService interface
- apps/auth-server/src/routes/auth.ts — existing route patterns, signUpRequestSchema usage
- packages/auth-types/src/api/admin-requests.ts — existing admin request schemas
- packages/auth-db/src/queries/tenant-queries.ts — insertTenant, findTenantBySlug
- packages/auth-db/src/queries/user-queries.ts — insertUser, findUserByEmail
- packages/auth-db/src/queries/credential-queries.ts — insertCredential
- packages/auth-authz/src/client/openfga-client.ts — writeTuple method
- apps/auth-server/src/server.ts — how services are wired in resolveServices

BUILD:

1. ADD registerTenantRequestSchema to @bastion/auth-types:
   File: packages/auth-types/src/api/admin-requests.ts
   - Add registerTenantRequestSchema = z.object({
       organizationName: z.string().min(1).max(255),
       slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).min(1).max(63).optional(),
       email: z.string().email(),
       password: z.string().min(8).max(128),
       displayName: z.string().min(1).max(255),
     })
   - Export type: RegisterTenantRequest = z.infer<typeof registerTenantRequestSchema>
   - Add to the barrel export in packages/auth-types/src/index.ts

2. ADD slugify helper:
   File: apps/auth-server/src/services/auth-service.ts (or a new utils file)
   - Create a function slugify(name: string): string
     a. Convert to lowercase
     b. Replace non-alphanumeric with hyphens
     c. Collapse multiple hyphens
     d. Trim leading/trailing hyphens
     e. Truncate to 63 characters
   - Create a function generateUniqueSlug(baseName: string, findBySlug: (slug: string) => Promise<unknown | undefined>): Promise<string>
     a. Slugify the base name
     b. Check if slug is taken via findBySlug
     c. If taken, append -2, -3, etc. until unique (max 10 attempts)
     d. If all attempts fail, append a random 4-char suffix

3. ADD registerTenant method to AuthService interface and implementation:
   File: apps/auth-server/src/services/auth-service.ts
   - Add to AuthService interface:
     readonly registerTenant: (request: RegisterTenantRequest) => Promise<{
       tokens: { accessToken: string; refreshToken: string; expiresIn: number };
       tenant: Record<string, unknown>;
       user: Record<string, unknown>;
     }>;
   - Implement registerTenantOp:
     a. Generate slug from organizationName if not provided (using generateUniqueSlug with findTenantBySlug)
     b. If slug provided, validate uniqueness via findTenantBySlug — throw ValidationError if taken
     c. Call insertTenant with { name: organizationName, slug, plan: 'free', status: 'active' }
     d. Check email uniqueness via findUserByEmail — throw ValidationError("Email already registered")
     e. Hash password via passwordService.hashPassword
     f. Call insertUser with { email, displayName, tenantId: newTenant.id, status: 'active', emailVerified: false }
     g. Call insertCredential with { userId, type: 'password', credential: hashedPassword }
     h. Write OpenFGA tuples (best-effort, wrapped in try/catch):
        - user:{userId} → admin → tenant:{tenantId}
        - user:{userId} → member → tenant:{tenantId}
        Do NOT write user:{userId} → admin → system:platform (that is only for explicit promotion)
     i. Call insertAuditLog with action 'auth.tenant.registered'
     j. Call issueTokens to create access + refresh tokens for the new user
     k. Return { tokens, tenant: sanitizeTenant(newTenant), user: sanitizeUser(newUser) }
   - Wire registerTenant into the return object of createAuthService

4. ADD route in apps/auth-server/src/routes/auth.ts:
   - Register BEFORE the sign-up route (order matters for path matching)
   - POST /api/v1/auth/register-tenant
   - No requireAuth hook (this is a PUBLIC endpoint)
   - No x-tenant-id header required
   - Parse body with registerTenantRequestSchema
   - Call authService.registerTenant(body)
   - Return 201 with { data: { tokens, tenant, user } }
   - Structured Pino log: 'Tenant registered', tenantId, userId (no secrets)

5. ADD unit tests:
   File: apps/auth-server/tests/unit/routes/register-tenant.test.ts
   - Test POST /auth/register-tenant creates tenant, user, and returns tokens
   - Test returns 400 for invalid email format
   - Test returns 400 for password too short
   - Test returns 400 for missing organizationName
   - Test returns 409/400 for duplicate email
   - Test returns 409/400 for duplicate slug
   - Test auto-generates slug from organization name when slug not provided
   - Test auto-generated slug deduplication (appends suffix when taken)
   - Test OpenFGA tuples are written for admin + member on tenant (NOT system:platform)
   - Test succeeds even if OpenFGA writeTuple fails (best-effort)

   File: apps/auth-server/tests/unit/services/auth-service-register-tenant.test.ts
   - Test registerTenant creates tenant with correct fields
   - Test registerTenant hashes password via passwordService
   - Test slugify helper produces valid kebab-case
   - Test generateUniqueSlug appends counter on collision

CONSTRAINTS:
- This endpoint does NOT require authentication (it IS the registration)
- This endpoint does NOT require x-tenant-id header
- Does NOT grant system:platform admin — only tenant-level admin
- OpenFGA tuple writes are best-effort — must not block registration
- Slug must be valid kebab-case (lowercase alphanumeric + hyphens)
- Follow existing patterns in auth-service.ts and auth.ts exactly
- All errors use BastionError hierarchy (ValidationError, etc.)
- No raw SQL — use existing Drizzle query builders
- Secrets never in logs or error messages

VALIDATION:
pnpm --filter @bastion/auth-types test && pnpm --filter @bastion/auth-types typecheck
pnpm --filter @bastion/auth-server test && pnpm --filter @bastion/auth-server typecheck && pnpm lint

DONE WHEN:
- POST /api/v1/auth/register-tenant creates tenant + user + tokens atomically
- Auto-generated slugs are unique and valid kebab-case
- OpenFGA grants tenant admin (not platform admin) permissions
- All existing tests still pass
- All new endpoints have tests covering happy path and error cases
```

---

### Step 2: UI — Sign-Up Redesign ("Create Your Organization")

**Goal:** Redesign the sign-up page as an organization registration flow, create a new `RegisterTenantForm` component, wire it to the new backend endpoint, and redirect to the Getting Started wizard on success.

**Why:** The current sign-up page creates a user within an existing tenant (requires `VITE_TENANT_ID`). With self-service tenant registration, the sign-up page should instead onboard new organizations. Existing user creation within a tenant is done by tenant admins via the admin panel.

```
Read AGENTS.md fully. You are the UI Agent redesigning the sign-up flow for @bastion/bastion-ui.

CONTEXT:
The sign-up page currently uses SignUpForm which calls authStore.signUp() — this creates a user
in an existing tenant. We are replacing this with a "Create Your Organization" flow that calls
the new POST /api/v1/auth/register-tenant endpoint. After registration, the user is redirected
to /admin/getting-started to set up their first client.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/auth/sign-up.tsx — current sign-up page
- apps/bastion-ui/src/components/forms/sign-up-form.tsx — current sign-up form
- apps/bastion-ui/src/services/auth-api.ts — existing auth API service
- apps/bastion-ui/src/stores/auth-store.ts — Zustand auth store
- apps/bastion-ui/src/stores/tenant-store.ts — tenant context store
- apps/bastion-ui/src/lib/api-client.ts — API client with skipAuth option
- packages/auth-types/src/api/admin-requests.ts — registerTenantRequestSchema

BUILD:

1. ADD registerTenant to auth API service:
   File: apps/bastion-ui/src/services/auth-api.ts
   - Add method: registerTenant(body: {
       organizationName: string;
       slug?: string;
       email: string;
       password: string;
       displayName: string;
     })
   - Calls POST /api/v1/auth/register-tenant with skipAuth: true (public endpoint, no Bearer token)
   - Returns { data: { tokens, tenant, user } }

2. ADD registerTenant action to auth store:
   File: apps/bastion-ui/src/stores/auth-store.ts
   - Add registerTenant action to the AuthState interface and implementation:
     a. Call authApi.registerTenant(body)
     b. Call storeTokens with returned tokens (same pattern as signIn/signUp)
     c. Call fetchUser to populate user state
     d. Call useTenantStore.getState().fetchAvailableTenants()
     e. Call useTenantStore.getState().checkPlatformAdmin()
     f. Wrap tenant calls in try/catch (non-fatal)

3. CREATE apps/bastion-ui/src/components/forms/register-tenant-form.tsx:
   - React Hook Form with Zod validation
   - Fields:
     a. Organization Name (Input, required, min 1, max 255)
        - On change: auto-generate slug preview below (non-editable display)
        - Slug preview shown as muted text: "your-org-name" with slugify logic
     b. Email (Input, type=email, required)
     c. Display Name (Input, required, min 1, max 255)
     d. Password (Input, type=password, required, min 8, max 128)
     e. Confirm Password (Input, type=password, must match password)
   - Submit button: "Create Organization" with loading state
   - On submit:
     a. Call useAuth().registerTenant({ organizationName, email, password, displayName })
     b. On success: navigate to /admin/getting-started
     c. On error: show error toast with message
   - Client-side slugify helper (same logic as backend):
     toLowerCase, replace non-alnum with hyphens, collapse, trim
   - Follow existing form patterns (sign-up-form.tsx, tenant-form.tsx)

4. MODIFY apps/bastion-ui/src/pages/auth/sign-up.tsx:
   - Replace SignUpForm import with RegisterTenantForm
   - Update page title: "Create Your Organization"
   - Update description: "Start managing your application's authentication"
   - Render <RegisterTenantForm /> instead of <SignUpForm />
   - Keep the bottom link: "Already have an account? Sign in" → /sign-in
   - The old SignUpForm file (sign-up-form.tsx) remains but is no longer imported from sign-up.tsx
     (tenant admins create users via admin panel instead)

5. ADD MSW mock handler:
   File: apps/bastion-ui/src/tests/mocks/handlers.ts
   - Add handler for POST /api/v1/auth/register-tenant:
     Return 201 with { data: {
       tokens: { accessToken: 'mock-access-token', refreshToken: 'mock-refresh-token', expiresIn: 900 },
       tenant: { id: 'tenant-new', name: 'Test Org', slug: 'test-org', plan: 'free' },
       user: { id: 'user-new', email: 'test@example.com', displayName: 'Test User' }
     } }

6. ADD tests:
   File: apps/bastion-ui/src/tests/unit/components/register-tenant-form.test.tsx:
   - Test form renders all fields (org name, email, display name, password, confirm)
   - Test slug preview updates as organization name is typed
   - Test validation: empty org name shows error
   - Test validation: password mismatch shows error
   - Test validation: short password shows error
   - Test successful submission calls registerTenant and navigates
   - Test error state shows toast message

   File: apps/bastion-ui/src/tests/unit/pages/sign-up-redesigned.test.tsx:
   - Test sign-up page renders "Create Your Organization" title
   - Test sign-up page renders RegisterTenantForm (not SignUpForm)
   - Test "Already have an account?" link points to /sign-in

CONSTRAINTS:
- The slug preview is display-only — the server auto-generates the final slug
- The form does NOT send slug to the backend (let server handle deduplication)
- skipAuth: true on the API call (no auth token required for registration)
- Follow existing shadcn/ui component patterns exactly
- Keep each file under 300 lines
- All existing tests must still pass

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

### Step 3: Backend — Tenant Admin Isolation Tests

**Goal:** Write comprehensive isolation tests verifying that tenant admin permissions are correctly enforced — tenant admins can manage their own tenant's resources but cannot access other tenants or platform-level features.

**Why:** Tenant admin isolation is the most security-critical aspect of multi-tenancy. While the permission checks exist in the codebase, there are no dedicated tests verifying that a tenant admin is correctly blocked from cross-tenant access, platform admin endpoints, and privilege escalation. This step is verification and hardening, not new features.

```
Read AGENTS.md fully. You are the Test Agent writing tenant admin isolation tests for @bastion/auth-server.

CONTEXT:
The auth-server uses OpenFGA for authorization. Tenant admins have:
- user:{id} → admin → tenant:{tenantId} (manage own tenant)
- user:{id} → member → tenant:{tenantId} (belong to own tenant)
They do NOT have:
- user:{id} → admin → system:platform (platform-level access)

Admin routes check permissions via checkPermission(authzClient, userId, relation, object).
Tenant-scoped routes check against tenant:{tenantId}.
Platform-scoped routes check against system:platform.

REFERENCE FILES (read ALL of these first):
- apps/auth-server/src/routes/admin.ts — route patterns, checkPermission calls, extractContext
- apps/auth-server/src/services/admin-service.ts — service methods with permission requirements
- packages/auth-authz/src/client/openfga-client.ts — checkPermission, writeTuple, listObjects
- apps/auth-server/tests/unit/routes/ — existing test patterns and helpers
- apps/auth-server/tests/helpers/ — test setup, mock creation helpers

BUILD:

1. CREATE apps/auth-server/tests/unit/routes/admin-tenant-isolation.test.ts:

   Set up two tenants with separate admin users:
   - Tenant A: "Alpha Corp" with admin user alice@alpha.dev
   - Tenant B: "Beta Corp" with admin user bob@beta.dev
   - Neither user has system:platform permissions

   Test cases for Tenant Admin CAN do within own tenant:

   a. should allow tenant admin to list users in own tenant
      - alice calls GET /admin/users with x-tenant-id: tenantA
      - Mock checkPermission to return true for alice → can_read_users → tenant:tenantA
      - VERIFY: returns 200 with users

   b. should allow tenant admin to create a user in own tenant
      - alice calls POST /admin/users with x-tenant-id: tenantA
      - VERIFY: returns 201

   c. should allow tenant admin to update a user in own tenant
      - alice calls PATCH /admin/users/:id with x-tenant-id: tenantA
      - VERIFY: returns 200

   d. should allow tenant admin to delete a user in own tenant
      - alice calls DELETE /admin/users/:id with x-tenant-id: tenantA
      - VERIFY: returns 200 or 204

   e. should allow tenant admin to list/create/update clients in own tenant
      - VERIFY: 200/201 responses

   f. should allow tenant admin to list/create roles in own tenant
      - VERIFY: 200/201 responses

   Test cases for Tenant Admin CANNOT do cross-tenant:

   g. should return 403 when tenant admin lists users in another tenant
      - alice calls GET /admin/users with x-tenant-id: tenantB
      - Mock checkPermission to return false for alice → can_read_users → tenant:tenantB
      - VERIFY: returns 403

   h. should return 403 when tenant admin creates user in another tenant
      - alice calls POST /admin/users with x-tenant-id: tenantB
      - VERIFY: returns 403

   i. should return 404 when tenant admin requests user detail from different tenant
      - alice calls GET /admin/users/:bobUserId with x-tenant-id: tenantA
      - The user belongs to tenantB so findUserById returns user with different tenantId
      - VERIFY: returns 404 (not 403, to avoid leaking existence)

   Test cases for Tenant Admin CANNOT do platform operations:

   j. should return 403 when tenant admin lists all tenants
      - alice calls GET /admin/tenants (requires system:platform → can_read_tenants)
      - Mock checkPermission to return false for alice → can_read_tenants → system:platform
      - VERIFY: returns 403

   k. should return 403 when tenant admin creates a new tenant via admin endpoint
      - alice calls POST /admin/tenants
      - VERIFY: returns 403

   l. should return 403 when tenant admin deletes a tenant
      - alice calls DELETE /admin/tenants/:id
      - VERIFY: returns 403

   m. should return 403 when tenant admin tries to update another tenant
      - alice calls PATCH /admin/tenants/:tenantBId
      - VERIFY: returns 403

   Test cases for Privilege Escalation Prevention:

   n. should not grant system:platform when registering via register-tenant endpoint
      - Call POST /auth/register-tenant
      - Verify writeTuple is called for tenant admin + member but NOT for system:platform
      - VERIFY: the tuple user:{id} → admin → system:platform is NOT written

2. Follow existing test patterns:
   - Use the app creation helpers from the test setup
   - Mock authzClient.checkPermission to control permission outcomes
   - Mock database queries to return appropriate test data
   - Use Arrange/Act/Assert pattern with descriptive test names

CONSTRAINTS:
- Tests MUST NOT depend on execution order — each test is isolated
- Mock checkPermission to precisely control permission outcomes per test
- Use realistic UUIDs for tenant and user IDs
- Follow test naming: "should [expected behavior] when [condition]"
- No snapshot tests — assert explicitly
- Reset all mocks between tests (afterEach)

VALIDATION:
pnpm --filter @bastion/auth-server test

DONE WHEN:
- All 14+ isolation test cases pass
- Tests verify tenant admin can manage own tenant resources
- Tests verify tenant admin cannot access cross-tenant resources
- Tests verify tenant admin cannot perform platform operations
- Tests verify register-tenant does not grant platform admin
- All existing tests still pass
```

---

### Step 4: UI — Onboarding Polish

**Goal:** Polish the Getting Started wizard and dashboard for brand-new tenant admins who have zero clients, ensuring the onboarding flow works end-to-end from registration to first client setup.

**Why:** After Step 2, new tenant admins land on /admin/getting-started after registration. The wizard needs to work flawlessly with real data: actual tenant ID, actual client ID after creation, and code snippets with interpolated values. The dashboard also needs a more prominent welcome state for empty tenants.

```
Read AGENTS.md fully. You are the UI Agent polishing the onboarding experience for @bastion/bastion-ui.

CONTEXT:
New tenant admins register via "Create Your Organization" (Step 2), get redirected to
/admin/getting-started, and need to create their first client and get integration credentials.
The Getting Started wizard was built in PromptBook-MultiTenant Step 6, but needs polish for
the self-service tenant admin use case.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/admin/getting-started.tsx — existing wizard
- apps/bastion-ui/src/pages/admin/dashboard.tsx — existing dashboard
- apps/bastion-ui/src/stores/tenant-store.ts — currentTenantId, currentTenant
- apps/bastion-ui/src/services/clients-api.ts — client API service
- apps/bastion-ui/src/hooks/use-tenant.ts — tenant hook

BUILD:

1. MODIFY apps/bastion-ui/src/pages/admin/getting-started.tsx:
   - Verify Step 1 (Create/Select Client) works when no clients exist:
     a. The "no clients" state should show a simplified creation form
     b. After creating a client, the wizard should advance to Step 2 automatically
     c. If clients already exist, show a selectable list with radio buttons
   - Verify Step 2 (Your Credentials) uses REAL values:
     a. Tenant ID from useTenant().currentTenantId (not a placeholder)
     b. Client ID from the client created/selected in Step 1
     c. Both values in monospace bordered boxes with functional Copy buttons
     d. If either value is missing, show a warning: "Value not available — go back to Step 1"
   - Verify Step 3 (Install the SDK) code blocks:
     a. npm install @bastion/auth-sdk
     b. pnpm add @bastion/auth-sdk
     c. yarn add @bastion/auth-sdk
     d. All with Copy buttons that work
   - Verify Step 4 (Add Authentication) code snippets:
     a. React example uses actual tenantId and clientId from Steps 1-2
     b. Code must be syntactically valid TypeScript
     c. Replace any hardcoded placeholder UUIDs with real values
   - Verify Step 5 (Test It Out):
     a. Links to "View your users" → /admin/users
     b. Links to "View sessions" → /admin/sessions
     c. "Go to Dashboard" button → /admin/dashboard
   - Fix any issues found during verification

2. MODIFY apps/bastion-ui/src/pages/admin/dashboard.tsx:
   - For new tenants with zero clients, show a full-width welcome banner:
     a. Card with gradient background or subtle border highlight
     b. Title: "Welcome to Bastion!"
     c. Description: "Get started by setting up your first client application."
     d. Primary CTA button: "Start Setup" → /admin/getting-started
     e. Secondary link: "Or explore the dashboard"
   - This banner replaces the small "Getting Started" card for empty tenants
   - If the tenant has at least one client, show the normal dashboard with stats
   - Keep the existing "Getting Started" sidebar link for returning to the wizard later

3. ADD or UPDATE tests:
   File: apps/bastion-ui/src/tests/unit/pages/getting-started-polish.test.tsx:
   - Test Step 1 renders creation form when no clients exist
   - Test Step 1 renders client list when clients exist
   - Test Step 2 displays real tenant ID from tenant store
   - Test Step 2 displays real client ID from selected client
   - Test Copy button calls navigator.clipboard.writeText with correct value
   - Test Step 4 code snippets contain interpolated tenant and client IDs
   - Test Back/Next navigation between all 5 steps

   File: apps/bastion-ui/src/tests/unit/pages/dashboard-welcome.test.tsx:
   - Test welcome banner renders when tenant has zero clients
   - Test welcome banner has "Start Setup" link to /admin/getting-started
   - Test normal dashboard renders when tenant has clients

CONSTRAINTS:
- Code snippets must use string interpolation (template literals), not dangerouslySetInnerHTML
- Copy-to-clipboard uses navigator.clipboard.writeText with try/catch fallback
- Keep each page file under 300 lines — extract step sub-components if needed
- Wizard state is local (useState), not persisted — resets on navigate away
- All framework code examples must be syntactically valid TypeScript
- Follow existing shadcn/ui component patterns

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

### Step 5: Test Regression Fix + Polish

**Goal:** Run the full test suite across all packages, fix any broken tests (especially sign-up related tests affected by the register-tenant redesign), and ensure all apps build and typecheck.

**Why:** Steps 1-4 modified core files: auth-service.ts (new method), auth.ts (new route), sign-up.tsx (redesigned), auth-store.ts (new action), auth-api.ts (new method), and dashboard.tsx (welcome banner). Existing tests for these files may have broken expectations. MSW handlers need updating for the new endpoint.

```
Read AGENTS.md fully. You are the Test Agent ensuring quality across all packages after the tenant admin changes.

1. RUN THE FULL TEST SUITE to identify failures:
   pnpm --filter @bastion/auth-types test
   pnpm --filter @bastion/auth-server test
   pnpm --filter @bastion/bastion-ui test
   pnpm --filter @bastion/sample-app test

2. For EACH failing test, read the test file AND the source file it tests.
   Understand what changed in Steps 1-4 and update the test accordingly:

   Common breakages to look for:
   a. sign-up.test.tsx — page now renders "Create Your Organization" not "Sign Up" / "Create Account"
   b. sign-up-form.test.tsx — form may still pass since file exists, but sign-up page no longer uses it
   c. auth-store.test.ts — new registerTenant action needs mock for authApi.registerTenant
   d. auth-api.test.ts — new registerTenant method needs test
   e. dashboard.test.tsx — now has welcome banner for empty tenants
   f. getting-started.test.tsx — may have updated assertions
   g. auth-service.test.ts — new registerTenant method in the service

3. Fix ALL MSW mock handlers:
   File: apps/bastion-ui/src/tests/mocks/handlers.ts
   - Ensure handler exists for POST /api/v1/auth/register-tenant
   - Verify all existing handlers still match current API patterns

4. RUN COVERAGE:
   pnpm --filter @bastion/bastion-ui test:coverage
   pnpm --filter @bastion/auth-server test:coverage
   If coverage drops below threshold, add tests for new code from Steps 1-4.

5. FINAL CHECKS:
   a. No console.log statements (use Pino logger on backend)
   b. No `any` types in new code
   c. No TODO without issue numbers
   d. All new exported functions have JSDoc comments
   e. All imports are correct and used

6. Update MSW handlers for sample-app if it references sign-up:
   File: apps/sample-app/ test files (if any reference the sign-up flow)
   - The sample-app sign-up is UNAFFECTED (it has its own sign-up form)
   - But verify it still works

VALIDATION:
pnpm --filter @bastion/auth-types test && pnpm --filter @bastion/auth-types typecheck
pnpm --filter @bastion/auth-server test && pnpm --filter @bastion/auth-server typecheck
pnpm --filter @bastion/bastion-ui test && pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/sample-app test && pnpm --filter @bastion/sample-app typecheck
pnpm typecheck && pnpm lint

Fix ALL issues until EVERY command passes with zero errors.

DONE WHEN:
- All existing tests pass (including any updated for the sign-up redesign)
- All new tests from Steps 1-4 pass
- Zero TypeScript errors across entire monorepo
- Zero lint warnings/errors
- All apps build successfully
- No regressions in sample-app or auth-server
```

---

## Section 2: Browser Tests

> All tests require: auth-server (:3000), bastion-ui (:5173), and optionally sample-app (:5174) running.
> Docker infrastructure must be up (Postgres, Valkey, OpenFGA).
> The runner script auto-starts services and kills any processes on used ports before test steps.

---

### Step 6: Test — New Tenant Admin Registration

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Register a new organization via the redesigned sign-up page, verify the tenant is
created, the user is an admin of that tenant, and the correct post-registration state is shown.

PRECONDITION: Auth-server running on :3000, bastion-ui running on :5173, Docker infrastructure up.

STEPS:
1. Navigate to http://localhost:5173/sign-up
   → VERIFY: Page title is "Create Your Organization" (not "Sign Up" or "Create Account")
   → VERIFY: Form has fields: Organization Name, Email, Display Name, Password, Confirm Password

2. Type "Acme Corp" into the Organization Name field
   → VERIFY: Slug preview appears below the field showing "acme-corp"

3. Fill in the remaining fields:
   - Email: acme@test.dev
   - Display Name: Acme Admin
   - Password: AcmeAdmin123!
   - Confirm Password: AcmeAdmin123!
   Click "Create Organization" button
   → VERIFY: No error messages appear
   → VERIFY: Redirected to /admin/getting-started OR /admin/dashboard

4. Check the tenant context:
   → VERIFY: Tenant switcher in topbar shows "Acme Corp" (not empty or "Select Tenant")

5. Check the sidebar:
   → VERIFY: Navigation items visible: Dashboard, Getting Started, Users, Clients, Roles, Sessions, Settings
   → VERIFY: "Tenants" nav item is NOT visible (tenant admin, not platform admin)

6. Check the topbar:
   → VERIFY: "Platform Admin" badge is NOT visible (register-tenant does not grant platform admin)

7. Navigate to http://localhost:5173/admin/dashboard
   → VERIFY: Dashboard loads without 403 or 500 errors
   → VERIFY: Welcome banner or Getting Started card is visible (new tenant with 0 clients)

IF ANY STEP FAILS:
1. Take a screenshot
2. Check auth-server logs: read /tmp/auth-server.log (last 50 lines)
3. Check browser console for errors (use list_console_messages)
4. Read relevant source files to identify the issue
5. Fix the code
6. Run: pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
7. If backend changed: pnpm --filter @bastion/auth-server typecheck && restart server
8. Re-test from the failing step

DONE WHEN: Organization registered, tenant switcher shows "Acme Corp", sidebar has no "Tenants"
item, no "Platform Admin" badge, dashboard loads with welcome state.
```

---

### Step 7: Test — Tenant Admin User + Role Management

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: As the tenant admin from Step 6, create a user, create a role, assign the role to
the user, and verify the management features work within the tenant context.

PRECONDITION: Signed in as "Acme Admin" (acme@test.dev) from Step 6. Tenant is "Acme Corp".

STEPS:
1. Navigate to http://localhost:5173/admin/users
   → VERIFY: Users list page loads
   → VERIFY: At least 1 user visible (the admin user acme@test.dev)

2. Click "Create User" button
   → VERIFY: User creation form appears
   Fill in:
   - Email: member@acme.dev
   - Password: Member123!
   - Display Name: Team Member
   Click submit / create
   → VERIFY: Success message or toast
   → VERIFY: Redirected to user list or user detail

3. Navigate to http://localhost:5173/admin/users
   → VERIFY: Users list now shows 2 users (Acme Admin + Team Member)
   → VERIFY: member@acme.dev is visible in the list

4. Navigate to http://localhost:5173/admin/roles
   → VERIFY: Roles list page loads

5. Click "Create Role" button
   → VERIFY: Role creation form appears
   Fill in:
   - Name: editor
   - Description: Can edit resources within the organization
   Click submit / create
   → VERIFY: Success message
   → VERIFY: "editor" role appears in the roles list

6. Navigate back to users list, click on "Team Member" (member@acme.dev)
   → VERIFY: User detail page loads with user info

7. Find the role assignment section (may be a tab, dropdown, or button)
   Assign the "editor" role to this user
   → VERIFY: Success message
   → VERIFY: The "editor" role appears on the user's detail page

8. Navigate back to http://localhost:5173/admin/users
   → VERIFY: Users list still shows 2 users
   → VERIFY: No errors or permission issues

IF ANY STEP FAILS:
1. Take a screenshot
2. Check auth-server logs for request/response details
3. Check browser console for errors
4. If 403: check OpenFGA tuples — acme@test.dev should have admin → tenant:{acmeTenantId}
5. Fix code, validate, restart if needed, re-test

DONE WHEN: Created user member@acme.dev, created role "editor", assigned role to user,
users list shows 2 users, role visible on user detail.
```

---

### Step 8: Test — Tenant Admin Client Creation

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: As the tenant admin, create an OAuth client application and verify client details.

PRECONDITION: Signed in as "Acme Admin" (acme@test.dev) from Step 6. Tenant is "Acme Corp".

STEPS:
1. Navigate to http://localhost:5173/admin/clients
   → VERIFY: Clients list page loads
   → VERIFY: May be empty (no clients yet for this new tenant)

2. Click "Create Client" button
   → VERIFY: Client creation form appears

3. Fill in the form:
   - Name: Acme Web App
   - Type: SPA (or "Single Page Application" if shown as full text)
   - Redirect URI: http://localhost:3000/callback
   Click submit / create
   → VERIFY: Success message or toast
   → VERIFY: Client detail page shown OR redirected to clients list

4. If on client detail, verify:
   → VERIFY: Client name shows "Acme Web App"
   → VERIFY: Client ID is displayed (a UUID)
   → VERIFY: Type badge shows "SPA" or equivalent
   → VERIFY: Redirect URI shows http://localhost:3000/callback

5. Navigate to http://localhost:5173/admin/clients
   → VERIFY: Clients list shows "Acme Web App"
   → VERIFY: Type column shows "SPA"

6. Click on "Acme Web App" in the list
   → VERIFY: Client detail page loads with full configuration
   → VERIFY: Client ID is a valid UUID (not placeholder)

IF ANY STEP FAILS:
1. Take a screenshot
2. Check auth-server logs for client creation request/response
3. Check if the admin route requires specific permission check
4. Fix code, validate, restart if needed, re-test

DONE WHEN: Client "Acme Web App" created, detail shows Client ID and type badge,
client list shows the new client.
```

---

### Step 9: Test — Getting Started Wizard E2E

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Walk through the complete Getting Started wizard, verify all 5 steps work with
real data (real tenant ID, real client ID, working copy buttons, valid code snippets).

PRECONDITION: Signed in as "Acme Admin". Tenant "Acme Corp" has at least one client
("Acme Web App" from Step 8).

STEPS:
1. Navigate to http://localhost:5173/admin/getting-started
   → VERIFY: Wizard loads with step progress indicator
   → VERIFY: Step 1 is active

2. Step 1 — "Create Your First Client" or "Choose a Client":
   → VERIFY: Existing client "Acme Web App" is shown as a selectable option
   Select "Acme Web App"
   Click "Next"
   → VERIFY: Advances to Step 2

3. Step 2 — "Your Credentials":
   → VERIFY: Tenant ID is displayed (a real UUID, not a placeholder like "your-tenant-id")
   → VERIFY: Client ID is displayed (a real UUID matching the selected client)
   → VERIFY: Both values are in monospace bordered boxes
   → VERIFY: Copy buttons are present next to each value
   Click the Copy button for Tenant ID
   → VERIFY: Toast or visual feedback indicates "Copied!" (check clipboard if possible)
   Click "Next"
   → VERIFY: Advances to Step 3

4. Step 3 — "Install the SDK":
   → VERIFY: Package manager tabs visible (npm / pnpm / yarn or similar)
   → VERIFY: Code block shows install command (e.g., npm install @bastion/auth-sdk)
   → VERIFY: Copy button present
   Click "Next"
   → VERIFY: Advances to Step 4

5. Step 4 — "Add Authentication":
   → VERIFY: Framework tabs visible (React / Next.js / Fastify / Express or similar)
   → VERIFY: Code snippet is visible with actual tenant ID and client ID interpolated
   → VERIFY: The UUIDs in the code match the values from Step 2 (not hardcoded placeholders)
   Click "Next"
   → VERIFY: Advances to Step 5

6. Step 5 — "Test It Out":
   → VERIFY: Verification checklist or guidance is shown
   → VERIFY: Link to "View your users" navigates to /admin/users
   → VERIFY: "Go to Dashboard" button is present
   Click "Go to Dashboard"
   → VERIFY: Navigated to /admin/dashboard

7. Navigate back to /admin/getting-started
   → VERIFY: Wizard resets to Step 1 (state is not persisted)
   Click "Back" on Step 1
   → VERIFY: Nothing happens (Back disabled or hidden on Step 1)

IF ANY STEP FAILS:
1. Take a screenshot
2. Check if tenant store has currentTenantId populated
3. Check if client data is loaded from the API
4. Read apps/bastion-ui/src/pages/admin/getting-started.tsx
5. Fix code, validate, re-test

DONE WHEN: All 5 wizard steps work with real data, copy buttons functional, code snippets
contain actual UUIDs, Back/Next navigation works correctly.
```

---

### Step 10: Test — Permission Isolation

```
You are the QA Agent. Use your browser tool to test permission isolation for tenant admins.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Verify that a tenant admin CANNOT access platform-level features, CANNOT see
platform admin UI elements, and is blocked from navigating to restricted pages.

PRECONDITION: Signed in as "Acme Admin" (acme@test.dev) — a tenant admin who was created
via register-tenant (NOT a platform admin).

STEPS:
1. Check the sidebar navigation:
   → VERIFY: "Tenants" nav item is NOT visible in the sidebar
   → VERIFY: These items ARE visible: Dashboard, Users, Clients, Roles, Sessions, Settings

2. Check the topbar:
   → VERIFY: "Platform Admin" badge is NOT visible anywhere
   → VERIFY: Tenant switcher shows "Acme Corp" (the only tenant for this user)

3. Navigate directly to http://localhost:5173/admin/tenants
   → VERIFY: Access Denied page is shown OR user is redirected to dashboard
   → VERIFY: No crash, no blank page, no console errors
   → VERIFY: The page shows a helpful message (e.g., "You don't have permission to access this page")

4. Navigate directly to http://localhost:5173/admin/tenants/new
   → VERIFY: Access Denied page or redirect (same behavior as step 3)

5. Use evaluate_script to test API-level isolation:
   Execute in browser:
   fetch('/api/v1/admin/tenants', {
     headers: {
       'Authorization': 'Bearer ' + JSON.parse(sessionStorage.getItem('bastion-auth') || localStorage.getItem('bastion-auth') || '{}')?.state?.accessToken,
       'Content-Type': 'application/json'
     }
   }).then(r => ({ status: r.status, ok: r.ok }))
   → VERIFY: Response status is 403 (Forbidden), not 200

6. Navigate to http://localhost:5173/admin/users
   → VERIFY: Users list loads successfully (tenant admin CAN manage own users)
   → VERIFY: Shows users from "Acme Corp" tenant only

7. Navigate to http://localhost:5173/admin/clients
   → VERIFY: Clients list loads successfully (tenant admin CAN manage own clients)

8. Navigate to http://localhost:5173/admin/roles
   → VERIFY: Roles list loads successfully (tenant admin CAN manage own roles)

9. If the dashboard has an "All Tenants" tab or cross-tenant overview:
   → VERIFY: "All Tenants" tab is NOT visible for tenant admins
   → VERIFY: Dashboard shows data only for "Acme Corp"

IF ANY STEP FAILS:
1. Take a screenshot
2. Check isPlatformAdmin value in tenant store (should be false)
3. Check PermissionRoute component logic
4. Check sidebar permission filtering
5. Check OpenFGA tuples for the user (should NOT have system:platform)
6. Fix code, validate, restart if needed, re-test

DONE WHEN:
- Sidebar hides "Tenants" for tenant admin
- No "Platform Admin" badge visible
- /admin/tenants shows Access Denied
- API call to /admin/tenants returns 403
- Tenant admin CAN access users, clients, roles within own tenant
- No cross-tenant data leakage
```

---

### Step 11: Test — Full Integration (Register, Client, Sample App)

```
You are the QA Agent. Use your browser tool to test the complete integration flow.
Base URLs: bastion-ui at http://localhost:5173, sample-app at http://localhost:5174

Read AGENTS.md before starting.

TEST CASE: Register a brand-new organization, create a client via the Getting Started wizard,
copy credentials, configure the sample-app, create a user, and sign in to the sample-app
with that user — verifying the entire tenant admin self-service flow end-to-end.

PRECONDITION: auth-server (:3000), bastion-ui (:5173), sample-app (:5174) all running.
Docker infrastructure up (Postgres, Valkey, OpenFGA).

STEPS:
1. SIGN OUT of any existing session in bastion-ui:
   Navigate to http://localhost:5173, if signed in click Sign Out
   → VERIFY: Redirected to /sign-in

2. REGISTER NEW ORGANIZATION:
   Navigate to http://localhost:5173/sign-up
   Fill in:
   - Organization Name: Integration Corp
   - Email: integration@test.dev
   - Display Name: Integration Admin
   - Password: IntegrationAdmin123!
   - Confirm Password: IntegrationAdmin123!
   Click "Create Organization"
   → VERIFY: Redirected to getting-started or dashboard
   → VERIFY: Tenant switcher shows "Integration Corp"

3. CREATE CLIENT via Getting Started wizard:
   Navigate to http://localhost:5173/admin/getting-started
   In Step 1: create a new client:
   - Name: Integration Test App
   - Type: SPA
   - Redirect URI: http://localhost:5174/callback (or http://localhost:3000/callback)
   → VERIFY: Client created successfully
   Proceed to Step 2

4. COPY CREDENTIALS:
   In Step 2, note the Tenant ID and Client ID displayed
   → VERIFY: Both are real UUIDs (not placeholders)
   Use evaluate_script to capture the values if needed for later steps

5. NAVIGATE TO SAMPLE APP:
   Navigate to http://localhost:5174
   → VERIFY: Redirected to /setup page (if not configured) or home page

6. CONFIGURE SAMPLE APP:
   On the setup page (or if the app has a configuration mechanism):
   - Enter the Tenant ID from Step 4
   - Enter the Client ID from Step 4
   - Leave API Base URL empty (uses proxy)
   Click "Save & Connect" or equivalent
   → VERIFY: Configuration saved
   → VERIFY: Redirected to /sign-in

7. CREATE A USER for sample-app sign-in:
   Switch back to bastion-ui at http://localhost:5173
   Navigate to /admin/users → Click "Create User"
   - Email: sample-user@integration.dev
   - Password: SampleUser123!
   - Display Name: Sample User
   → VERIFY: User created successfully

8. SIGN IN TO SAMPLE APP:
   Navigate to http://localhost:5174/sign-in
   Enter:
   - Email: sample-user@integration.dev
   - Password: SampleUser123!
   Click Sign In
   → VERIFY: No error messages
   → VERIFY: Redirected to /dashboard

9. VERIFY SAMPLE APP CONTEXT:
   On the sample-app dashboard:
   → VERIFY: User info is visible (email, display name)
   → VERIFY: Tenant context matches "Integration Corp" tenant
   → VERIFY: JWT claims show the correct tenant_id

IF ANY STEP FAILS:
1. Take a screenshot and note which step failed
2. Check auth-server logs: read /tmp/auth-server.log (last 50 lines)
3. Check browser console for errors in both bastion-ui and sample-app
4. Check sample-app config store in localStorage
5. If CORS errors: check auth-server CORS config for sample-app origin
6. If 401 on sample-app sign-in: verify the user was created in the correct tenant
7. Fix code, validate, restart services if needed, re-test from the failed step

DONE WHEN:
- New organization "Integration Corp" registered via self-service
- Client created via Getting Started wizard
- Credentials copied to sample-app
- User created in bastion-ui for the new tenant
- User can sign in to sample-app with correct tenant context
- Complete self-service flow works end-to-end without platform admin involvement
```

---

## Appendix: Running This PromptBook

```bash
# Start infrastructure (Docker: Postgres, Valkey, OpenFGA)
docker compose -f docker/docker-compose.yml up -d

# Run all steps (build first, then tests)
./scripts/run-promptbook-tenant-admin.sh

# Run only build prompts (Steps 1-5)
./scripts/run-promptbook-tenant-admin.sh --build-only

# Run only test prompts (Steps 6-11) — services auto-started
./scripts/run-promptbook-tenant-admin.sh --tests-only

# Run a single step
./scripts/run-promptbook-tenant-admin.sh --step 3

# Check current status
./scripts/run-promptbook-tenant-admin.sh --status

# Reset and start fresh
./scripts/run-promptbook-tenant-admin.sh --reset

# Retry failed steps
./scripts/run-promptbook-tenant-admin.sh --retry
```

## Appendix: Dependency Graph

```
Step 1 (Backend: Register Tenant Endpoint)
  └── Step 2 (UI: Sign-Up Redesign)
       ├── Step 3 (Backend: Tenant Admin Isolation Tests)
       └── Step 4 (UI: Onboarding Polish)
            └── Step 5 (Regression Fix + Polish)
                 ├── Step 6 (Test: New Tenant Admin Registration)
                 │    └── Step 7 (Test: Tenant Admin User + Role Management)
                 │         └── Step 8 (Test: Tenant Admin Client Creation)
                 │              └── Step 9 (Test: Getting Started Wizard E2E)
                 ├── Step 10 (Test: Permission Isolation)
                 └── Step 11 (Test: Full Integration)
```

## Appendix: Files Modified Summary

### New Files
- `packages/auth-types/src/api/admin-requests.ts` (registerTenantRequestSchema added)
- `apps/bastion-ui/src/components/forms/register-tenant-form.tsx`
- `apps/auth-server/tests/unit/routes/register-tenant.test.ts`
- `apps/auth-server/tests/unit/services/auth-service-register-tenant.test.ts`
- `apps/auth-server/tests/unit/routes/admin-tenant-isolation.test.ts`
- `apps/bastion-ui/src/tests/unit/components/register-tenant-form.test.tsx`
- `apps/bastion-ui/src/tests/unit/pages/sign-up-redesigned.test.tsx`
- `apps/bastion-ui/src/tests/unit/pages/getting-started-polish.test.tsx`
- `apps/bastion-ui/src/tests/unit/pages/dashboard-welcome.test.tsx`

### Modified Files
- `packages/auth-types/src/api/admin-requests.ts` (add registerTenantRequestSchema)
- `packages/auth-types/src/index.ts` (export new schema)
- `apps/auth-server/src/services/auth-service.ts` (add registerTenant method, slugify helpers)
- `apps/auth-server/src/routes/auth.ts` (add POST /auth/register-tenant route)
- `apps/bastion-ui/src/services/auth-api.ts` (add registerTenant method)
- `apps/bastion-ui/src/stores/auth-store.ts` (add registerTenant action)
- `apps/bastion-ui/src/pages/auth/sign-up.tsx` (redesign with RegisterTenantForm)
- `apps/bastion-ui/src/pages/admin/getting-started.tsx` (polish for new tenant admins)
- `apps/bastion-ui/src/pages/admin/dashboard.tsx` (welcome banner for empty tenants)
- `apps/bastion-ui/src/tests/mocks/handlers.ts` (add register-tenant MSW handler)

### Unchanged Files (verified, not modified)
- `apps/bastion-ui/src/components/forms/sign-up-form.tsx` (kept but no longer used from sign-up page)
- `apps/auth-server/src/routes/admin.ts` (permission checks already correct)
- `apps/auth-server/src/services/admin-service.ts` (existing methods verified)

---

_End of PromptBook-TenantAdmin.md — Execute in order. Each step builds on the previous._

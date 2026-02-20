# PromptBook-Production.md — Bastion Production Readiness & Browser Testing

> **Purpose:** Make Bastion fully functional in development AND production, then verify
> every feature via browser-based testing using Claude's Chrome extension.
>
> Executed by `scripts/run-promptbook-production.sh`.
>
> **Section 1 (Steps 1-7):** Fix prompts — code changes for production readiness.
> **Section 2 (Steps 8-17):** Test prompts — browser-based QA via Chrome extension.

---

## Section 1: Production Fixes

---

### Step 1: Persist ES256 Signing Keys in Valkey

**Goal:** Store the ES256 key pair in Valkey so access tokens survive server restarts. Currently, `generateES256KeyPair()` creates a new key on every boot, invalidating all existing tokens.

**Files to modify:**
- `apps/auth-server/src/server.ts` — `resolveServices()` function
- `packages/auth-core/src/tokens/signing-keys.ts` — add `serializeKeyPair` / `deserializeKeyPair` if not present

```
Read AGENTS.md fully. You are the Core Agent.

PROBLEM: The auth-server generates a fresh ES256 key pair on every restart (line ~213 of
apps/auth-server/src/server.ts, inside resolveServices()). This means every server restart
invalidates all previously issued access tokens — unacceptable for production.

FIX:
1. Read packages/auth-core/src/tokens/signing-keys.ts. Check if serializeKeyPair() and
   deserializeKeyPair() already exist. If not, implement them:
   - serializeKeyPair(keyPair) → JSON string with JWK-exported private + public key
   - deserializeKeyPair(json) → reconstructed CryptoKeyPair using jose importJWK

2. Modify apps/auth-server/src/server.ts resolveServices():
   - After confirming fastify.valkey exists (the Valkey client), attempt to GET a stored
     key pair from Valkey using key "bastion:signing-keys:es256"
   - If found, deserialize and use it
   - If not found, generate a new key pair, serialize it, and SET in Valkey
     (no expiration — keys persist until explicitly rotated)
   - The key ID should be read from config or default to "bastion-key-1"

3. Add tests:
   - Unit test for serializeKeyPair/deserializeKeyPair round-trip
   - Unit test in auth-server that verifies resolveServices reads from Valkey cache
     when key exists, and writes when it doesn't

CONSTRAINTS:
- Use jose library for JWK export/import (already a dependency)
- Do NOT change the key algorithm — must remain ES256
- The Valkey key should use the configured prefix (config.valkey.keyPrefix or "bastion:")
- Handle errors gracefully: if Valkey read fails, fall back to generating a new key pair
  (log a warning)

VALIDATION:
pnpm --filter @bastion/auth-core test && pnpm --filter @bastion/auth-server test && pnpm typecheck && pnpm lint

DONE WHEN: Server can restart and previously issued tokens remain valid.
```

---

### Step 2: Bootstrap OpenFGA Authorization Model on Startup

**Goal:** Auto-write the authorization model to OpenFGA on server boot so no manual API calls are needed.

**Files to modify:**
- `apps/auth-server/src/server.ts` — add bootstrap logic after authzClient creation
- `packages/auth-authz/src/models/authorization-model.json` — reference (read-only)
- `packages/auth-authz/src/models/model-loader.ts` — reference (read-only)

```
Read AGENTS.md fully. You are the API Agent.

PROBLEM: The OpenFGA store requires an authorization model before any permission checks work.
Currently there is no auto-bootstrap — if the model is not manually written via API call, all
admin routes fail with AUTHZ_CHECK_FAILED (500).

FIX:
1. Read packages/auth-authz/src/models/authorization-model.json (the FGA model definition).
2. Read packages/auth-authz/src/models/model-loader.ts to understand loadAuthorizationModel().
3. Read packages/auth-authz/src/client/openfga-client.ts to understand writeModel() and
   initializeStore().

4. In apps/auth-server/src/server.ts, inside resolveServices(), after the authzClient is
   successfully created (around the try/catch block that creates it):
   - Import authorization-model.json
   - Call loadAuthorizationModel() to parse and validate it
   - Call authzClient.writeModel() with the parsed model
   - This is idempotent — OpenFGA accepts re-writing the same model (it creates a new version)
   - Wrap in try/catch: if writeModel fails, log a warning but don't crash the server
     (the model may already exist from a previous boot)

5. Add a test that verifies the bootstrap happens during createApp() when infrastructure
   plugins are enabled.

CONSTRAINTS:
- The model write should happen ONCE on startup, not on every request
- Use the existing authzClient.writeModel() method — do NOT call OpenFGA API directly
- If authzClient creation itself fails (e.g., invalid storeId), skip the bootstrap gracefully
- Log the result: "Authorization model bootstrapped (model_id: ...)" or warning on failure

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm --filter @bastion/auth-authz test && pnpm typecheck && pnpm lint

DONE WHEN: Fresh docker-compose up + server start → admin routes work without manual FGA setup.
```

---

### Step 3: Auto-Grant Admin Permissions to First Tenant User

**Goal:** When a user signs up and is the first user in a tenant, automatically grant them admin permissions via OpenFGA tuples.

**Files to modify:**
- `apps/auth-server/src/services/auth-service.ts` — signUp function

```
Read AGENTS.md fully. You are the Core Agent.

PROBLEM: After sign-up, users have no OpenFGA permissions. The admin dashboard returns 403 for
everything because no relationship tuples exist. Currently someone must manually write FGA
tuples via API — this is not viable for development or production.

FIX:
1. Read apps/auth-server/src/services/auth-service.ts. Find the signUp function.
2. Read the AuthServiceDeps type — it should have an optional authzClient property.
   If not, add it: authzClient?: AuthzClient (from @bastion/auth-authz).

3. After a successful user creation in signUp:
   a. Count existing users in the tenant (query the DB for user count WHERE tenant_id = X)
   b. If this is the FIRST user (count was 0 before this sign-up, or count is 1 after):
      - Write these FGA tuples via authzClient.writeTuple():
        * user:{userId} → admin → tenant:{tenantId}
        * user:{userId} → member → tenant:{tenantId}
        * user:{userId} → admin → system:platform
      - Log: "First user in tenant — granted admin permissions"
   c. If NOT the first user:
      - Write only: user:{userId} → member → tenant:{tenantId}
      - Log: "User granted member permissions"
   d. Wrap ALL tuple writes in try/catch — they must NEVER cause sign-up to fail.
      If FGA is down, user still gets created, just without permissions (admin can fix later).

4. Read apps/auth-server/src/server.ts to verify that authzClient is passed to
   createAuthService. If it's not wired, wire it up (check the resolveServices function).

5. Add tests:
   - signUp grants admin+member tuples when user is first in tenant
   - signUp grants only member tuple when tenant already has users
   - signUp succeeds even if authzClient.writeTuple throws
   - signUp works when authzClient is undefined (no FGA configured)

CONSTRAINTS:
- Use the existing query functions from @bastion/auth-db to count users
- authzClient is OPTIONAL — the system must work without OpenFGA
- Tuple writes are best-effort — never block the sign-up response
- Do NOT modify the sign-up response schema — this is internal server logic only

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm typecheck && pnpm lint

DONE WHEN: Sign up → dashboard shows data → admin routes return 200 (not 403).
```

---

### Step 4: Fix DELETE Requests with Empty Body

**Goal:** Fix the UI's API client to not send `Content-Type: application/json` with empty body on DELETE requests (causes 400 from Fastify's body parser).

**Files to modify:**
- `apps/bastion-ui/src/lib/api-client.ts`
- `apps/bastion-ui/src/pages/admin/sessions/sessions-list.tsx` (if it constructs DELETE differently)

```
Read AGENTS.md fully. You are the API Agent.

PROBLEM: The bastion-ui API client sends DELETE requests with Content-Type: application/json
and an empty body. Fastify's body parser rejects empty JSON bodies with a 400 error. This
breaks session revocation and any other DELETE operation.

FIX:
1. Read apps/bastion-ui/src/lib/api-client.ts. Find how HTTP requests are constructed.

2. Fix the request builder for DELETE method:
   - Do NOT set Content-Type header for DELETE requests (unless a body is explicitly provided)
   - Do NOT set body for DELETE requests unless explicitly provided
   - The fix should be in the shared request function, not scattered across individual calls

3. Read apps/bastion-ui/src/pages/admin/sessions/sessions-list.tsx. Check how it calls
   the delete sessions endpoint. Fix if it explicitly passes an empty body.

4. Also check these files for similar issues:
   - apps/bastion-ui/src/pages/admin/users/ (user delete)
   - apps/bastion-ui/src/pages/admin/clients/ (client delete)
   - apps/bastion-ui/src/pages/admin/roles/ (role delete)
   - apps/bastion-ui/src/pages/admin/tenants/ (tenant delete)

5. If the auth-server's DELETE endpoints expect a body (e.g., DELETE /sessions requires
   { sessionId: string } in body), then keep the body but ensure Content-Type is set.
   The fix is specifically for DELETE calls that send EMPTY bodies.

CONSTRAINTS:
- Only modify the UI code — do NOT change auth-server behavior
- The fix should be minimal — just stop sending empty bodies with DELETE
- Keep the shared API client pattern intact

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint

DONE WHEN: DELETE requests from the UI no longer cause 400 errors on the auth-server.
```

---

### Step 5: Fix Logout Flow

**Goal:** Ensure sign-out properly sends the refresh token, clears client state, and redirects.

**Files to modify:**
- `apps/bastion-ui/src/stores/auth-store.ts`
- `apps/bastion-ui/src/lib/api-client.ts` (if logout endpoint call is there)

```
Read AGENTS.md fully. You are the API Agent.

PROBLEM: The sign-out flow may not properly send the refresh token to the server (needed to
revoke the token family), and may not fully clear client-side state.

FIX:
1. Read apps/bastion-ui/src/stores/auth-store.ts. Find the signOut/logout function.

2. Read apps/auth-server/src/routes/auth.ts. Find the logout endpoint. What does it expect
   in the request body? (Likely: { refreshToken: string })

3. Fix the UI signOut function:
   a. Send the stored refresh token in the logout request body
   b. On success OR failure, clear ALL auth state:
      - accessToken, refreshToken, user info
      - Any cached data in react-query (queryClient.clear())
   c. Redirect to /sign-in
   d. Do NOT throw errors if the logout API call fails — the user should always be able
      to sign out locally even if the server is unreachable

4. Verify the auth store properly exposes the refresh token for the logout call.

5. If there's a TokenRefreshInterceptor or similar, make sure it doesn't try to refresh
   tokens during the logout call itself (would cause an infinite loop).

CONSTRAINTS:
- The UI must always be able to sign out, even if the server is down
- Clear ALL client-side state on sign-out
- After sign-out, navigating to any protected route should redirect to /sign-in

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint

DONE WHEN: Sign out → all state cleared → redirect to sign-in → protected routes blocked.
```

---

### Step 6: Fix Token Refresh Flow

**Goal:** Ensure the API client properly intercepts 401 responses, refreshes the access token, and retries the original request.

**Files to modify:**
- `apps/bastion-ui/src/lib/api-client.ts`
- `apps/bastion-ui/src/stores/auth-store.ts`

```
Read AGENTS.md fully. You are the API Agent.

PROBLEM: When the access token expires (15min TTL), API calls return 401. The UI should
automatically refresh the token using the refresh token and retry the failed request.
This may not be working correctly, or may have race conditions with concurrent requests.

FIX:
1. Read apps/bastion-ui/src/lib/api-client.ts. Understand the current request/response flow.

2. Read apps/bastion-ui/src/stores/auth-store.ts. Find the refresh token logic.

3. Read apps/auth-server/src/routes/auth.ts. Find the refresh endpoint. What does it expect?
   (Likely: POST /api/v1/auth/refresh with { refreshToken: string })

4. Implement or fix the 401 interceptor in the API client:
   a. On 401 response (except for login/refresh/logout endpoints):
      - Get the current refresh token from the auth store
      - Call the refresh endpoint
      - On success: update the auth store with new accessToken + refreshToken
      - Retry the original request with the new access token
      - On refresh failure (e.g., refresh token also expired): sign out
   b. Handle concurrent 401s: if multiple requests get 401 at the same time,
      only ONE refresh should happen. Use a promise-based lock:
      - First 401 triggers the refresh, stores the promise
      - Subsequent 401s await the same promise
      - After refresh completes (success or failure), clear the promise

5. Ensure the refresh endpoint URL is NOT intercepted by the 401 handler
   (would cause infinite loop).

CONSTRAINTS:
- Only ONE refresh request at a time (no race conditions)
- Failed refresh → full sign-out (don't retry refresh)
- The interceptor should be transparent to calling code
- Do NOT modify auth-server code

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint

DONE WHEN: Token expires → automatic refresh → request retried → user stays logged in.
```

---

### Step 7: Add Tenant List Endpoint and Fix Tenant Management UI

**Goal:** Add `GET /api/v1/admin/tenants` with pagination and fix the tenant list page in the UI.

**Files to modify:**
- `apps/auth-server/src/routes/admin.ts`
- `apps/auth-server/src/services/admin-service.ts`
- `apps/bastion-ui/src/pages/admin/tenants/tenants-list.tsx`

```
Read AGENTS.md fully. You are the API Agent.

PROBLEM: The admin UI has a tenants list page, but the backend may not have a
GET /api/v1/admin/tenants endpoint with pagination. The UI page may be calling a
non-existent or broken endpoint.

FIX:
1. Read apps/auth-server/src/routes/admin.ts. Check if GET /admin/tenants exists.
   If not, add it.

2. Read apps/auth-server/src/services/admin-service.ts. Check if listTenants() exists.
   If not, add it:
   - Accept pagination params (page, limit)
   - Query tenants from DB with LIMIT/OFFSET
   - Return { data: Tenant[], pagination: { page, limit, total } }
   - Requires system-level permission: can_read_tenants on system:platform

3. If the endpoint already exists, verify it:
   - Uses pagination (paginationSchema from @bastion/auth-types)
   - Checks can_read_tenants permission on system:platform
   - Returns proper response format

4. Read apps/bastion-ui/src/pages/admin/tenants/tenants-list.tsx. Fix it to:
   - Call the correct endpoint
   - Handle the response format
   - Show loading/error/empty states
   - Display tenant ID, name, created date

5. Add tests for the listTenants endpoint:
   - Returns paginated list of tenants
   - Requires authentication
   - Requires can_read_tenants permission
   - Pagination works correctly

CONSTRAINTS:
- Follow existing admin route patterns for consistency
- Use existing pagination schema from @bastion/auth-types
- Tenant list requires system-level permission (not tenant-level)

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm --filter @bastion/bastion-ui typecheck && pnpm typecheck && pnpm lint

DONE WHEN: Tenants page in UI shows a list of tenants with pagination.
```

---

## Section 2: Browser Tests

> Each test uses Claude's Chrome extension to interact with the Bastion UI at http://localhost:5173.
> The auth-server must be running at http://localhost:3000.
> Run `scripts/start-services.sh` before executing test steps.

---

### Step 8: Test — Fresh Sign-Up

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Fresh user sign-up creates account and redirects to dashboard.

PRECONDITION: The application is running. No test user exists yet (or use a unique email).

STEPS:
1. Navigate to http://localhost:5173/sign-up
   → VERIFY: Sign-up form is visible with email, password, and confirm password fields

2. Fill in the form:
   - Email: testuser-{timestamp}@bastion.dev (use current timestamp for uniqueness)
   - Password: TestPassword123!
   - Confirm Password: TestPassword123!
   Click the sign-up / submit button
   → VERIFY: No error messages appear
   → VERIFY: User is redirected to the dashboard (URL contains /admin/dashboard or similar)

3. Check the dashboard content
   → VERIFY: Dashboard loads without 403 or 500 errors
   → VERIFY: Some data is visible (user count, or welcome message, or stats cards)

4. Check the browser's network tab or page content for errors
   → VERIFY: No red error toasts or banners visible

IF ANY STEP FAILS:
1. Take a screenshot and describe what you see
2. Check auth-server logs: read the file /tmp/auth-server.log (last 50 lines)
3. Identify the root cause (check apps/auth-server/src/ and apps/bastion-ui/src/)
4. Fix the code
5. Run validation: pnpm typecheck && pnpm lint
6. If backend changed, the server needs restart
7. Re-test the failing step

DONE WHEN: Fresh sign-up succeeds and dashboard shows data without errors.
```

---

### Step 9: Test — Sign-Out and Protected Route Guard

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Sign-out clears session and protected routes redirect to sign-in.

PRECONDITION: User is signed in from Step 8 (or sign in first).

STEPS:
1. Confirm you're on the dashboard and signed in
   → VERIFY: Dashboard or admin page is visible

2. Find and click the sign-out / logout button (may be in header, sidebar, or user menu)
   → VERIFY: User is redirected to /sign-in (or /login)
   → VERIFY: No error messages appear during sign-out

3. Try navigating directly to http://localhost:5173/admin/dashboard
   → VERIFY: User is redirected back to /sign-in (protected route guard works)

4. Try navigating to http://localhost:5173/admin/users
   → VERIFY: Also redirected to /sign-in

5. Check that no auth tokens remain visible in the page (no flash of dashboard content)
   → VERIFY: The sign-in page loads cleanly

IF ANY STEP FAILS:
1. Take a screenshot and describe what you see
2. Check if auth state was properly cleared (look at localStorage/sessionStorage)
3. Read apps/bastion-ui/src/stores/auth-store.ts and apps/bastion-ui/src/app.tsx
4. Fix the code (route guards, auth state cleanup)
5. Run validation: pnpm --filter @bastion/bastion-ui typecheck && pnpm lint
6. Re-test the failing step

DONE WHEN: Sign-out works, all protected routes redirect to sign-in.
```

---

### Step 10: Test — Sign-In with Existing Account

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Sign in with the account created in Step 8.

PRECONDITION: User was signed out in Step 9. The test user from Step 8 exists.

STEPS:
1. Navigate to http://localhost:5173/sign-in
   → VERIFY: Sign-in form is visible with email and password fields

2. Enter the credentials from Step 8:
   - Email: (the email used in Step 8)
   - Password: TestPassword123!
   Click sign in / submit
   → VERIFY: No error messages
   → VERIFY: Redirected to dashboard

3. Verify dashboard loads with data
   → VERIFY: Dashboard shows stats or content (not empty/error state)
   → VERIFY: No 401 or 403 errors in the page

4. Navigate to http://localhost:5173/admin/users
   → VERIFY: Users list page loads (may show the signed-up user)

IF ANY STEP FAILS:
1. Take a screenshot
2. Check auth-server logs: read /tmp/auth-server.log (last 50 lines)
3. If 401: check token issuance in auth-service signIn
4. If 403: check FGA tuples — the user should have admin permissions from Step 3 fix
5. Fix the code, run validation, restart server if needed, re-test

DONE WHEN: Sign-in succeeds, dashboard and admin pages load with data.
```

---

### Step 11: Test — Admin Create User

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create a new user via the admin panel.

PRECONDITION: Signed in as admin user.

STEPS:
1. Navigate to http://localhost:5173/admin/users
   → VERIFY: Users list page loads

2. Find and click "Create User" or "New User" or "Add User" button
   → VERIFY: User creation form appears

3. Fill in the form:
   - Email: newuser@bastion.dev
   - Password: NewUser123!Pass
   - Display Name: New Test User (if field exists)
   Click submit / create
   → VERIFY: Success message or redirect to user list
   → VERIFY: No error messages

4. Check the users list
   → VERIFY: The new user (newuser@bastion.dev) appears in the list

IF ANY STEP FAILS:
1. Take a screenshot
2. Check auth-server logs for the request/response
3. If 403: check FGA permissions for the signed-in user
4. If 400: check request body validation
5. If 500: check admin-service createUser implementation
6. Fix the code, run: pnpm typecheck && pnpm lint
7. Restart server if backend changed, re-test

DONE WHEN: Admin can create a user and see them in the list.
```

---

### Step 12: Test — User Detail and Edit

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: View user details and edit user information.

PRECONDITION: Signed in as admin. At least one user exists (from Step 11).

STEPS:
1. Navigate to http://localhost:5173/admin/users
   → VERIFY: Users list loads with at least one user

2. Click on a user row or "View" button to see user detail
   → VERIFY: User detail page loads with user info (email, name, status, created date)

3. Find and click "Edit" button
   → VERIFY: Edit form appears with pre-filled user data

4. Change the display name to "Updated Test User" (or another editable field)
   Click save / update
   → VERIFY: Success message appears
   → VERIFY: The updated value is reflected on the detail page

5. Go back to users list
   → VERIFY: The updated name is shown in the list

IF ANY STEP FAILS:
1. Take a screenshot
2. Check if the detail/edit endpoints exist (GET /admin/users/:id, PATCH /admin/users/:id)
3. Check auth-server logs for errors
4. Fix frontend (routes, API calls, forms) or backend (endpoints, service methods)
5. Run validation, restart if needed, re-test

DONE WHEN: View user detail and edit user info works end-to-end.
```

---

### Step 13: Test — Create and Assign Role

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create a role and assign it to a user.

PRECONDITION: Signed in as admin. At least one user exists.

STEPS:
1. Navigate to http://localhost:5173/admin/roles
   → VERIFY: Roles list page loads

2. Click "Create Role" or "New Role" button
   → VERIFY: Role creation form appears

3. Fill in:
   - Name: editor
   - Description: Can edit resources
   Click create / submit
   → VERIFY: Success message
   → VERIFY: "editor" role appears in the roles list

4. Navigate to a user's detail page (e.g., the user from Step 11)
   Find the role assignment section or navigate to a "roles" tab
   → VERIFY: Can see current roles (or empty state)

5. Assign the "editor" role to this user
   → VERIFY: Success message
   → VERIFY: The role appears in the user's role list

IF ANY STEP FAILS:
1. Take a screenshot
2. Check routes: POST /admin/roles, POST /admin/roles/assign
3. Check admin-service createRole, assignRole implementations
4. Fix code, validate, restart if needed, re-test

DONE WHEN: Create role + assign role to user works end-to-end.
```

---

### Step 14: Test — Create Client Application

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create an OAuth client application via the admin panel.

PRECONDITION: Signed in as admin.

STEPS:
1. Navigate to http://localhost:5173/admin/clients
   → VERIFY: Clients list page loads

2. Click "Create Client" or "New Client" button
   → VERIFY: Client creation form appears

3. Fill in the form:
   - Name: Test App
   - Redirect URIs: http://localhost:3001/callback (if field exists)
   - Any other required fields
   Click create / submit
   → VERIFY: Success message
   → VERIFY: Client details shown (possibly with client_id and client_secret)

4. Go back to clients list
   → VERIFY: "Test App" appears in the list

5. Click on "Test App" to view details
   → VERIFY: Client detail page shows configuration

IF ANY STEP FAILS:
1. Take a screenshot
2. Check POST /admin/clients endpoint and adminService.createClient
3. Check request body schema (adminCreateClientRequestSchema)
4. Fix code, validate, restart if needed, re-test

DONE WHEN: Create client app and view its details works end-to-end.
```

---

### Step 15: Test — Sessions View and Revoke

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: View active sessions and revoke a session.

PRECONDITION: Signed in as admin. At least one session exists (the current sign-in).

STEPS:
1. Navigate to http://localhost:5173/admin/sessions
   → VERIFY: Sessions list page loads
   → VERIFY: At least one session is visible (the current session)

2. Check session details displayed:
   → VERIFY: Each session shows some info (user, IP, created date, or similar)

3. Find a "Revoke" or "Delete" button on a session (NOT the current session if possible)
   Click it
   → VERIFY: Confirmation dialog appears (if any)
   → VERIFY: After confirmation, the session is removed from the list
   → VERIFY: No 400 error (this was the DELETE empty body bug from Step 4)

4. If there's a "Revoke All" button, test it:
   → VERIFY: Asks for confirmation
   → VERIFY: After confirmation, sessions are cleared (may log out current user)

IF ANY STEP FAILS:
1. Take a screenshot
2. Check if DELETE /sessions sends proper body (Step 4 fix)
3. Check auth-server session routes (apps/auth-server/src/routes/sessions.ts)
4. Fix code, validate, restart if needed, re-test

DONE WHEN: Sessions page loads, session revocation works without errors.
```

---

### Step 16: Test — MFA TOTP Enrollment

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Enroll TOTP MFA (verify the enrollment UI works up to QR code display).

PRECONDITION: Signed in as admin.

STEPS:
1. Navigate to MFA settings page. Try these URLs:
   - http://localhost:5173/admin/settings/mfa
   - http://localhost:5173/admin/mfa
   - http://localhost:5173/settings/security
   - Or find it via the navigation menu
   → VERIFY: MFA settings page loads

2. Find "Enable TOTP" or "Set up Authenticator" button
   Click it
   → VERIFY: QR code is displayed (or a setup URI)
   → VERIFY: A secret key is shown (for manual entry)

3. Note: We cannot scan the QR code in a browser test, but verify the UI elements:
   → VERIFY: QR code image renders (not broken)
   → VERIFY: There's a verification code input field
   → VERIFY: There's a "Verify" or "Confirm" button

4. If possible, verify that the TOTP secret was generated server-side:
   → Check auth-server logs for TOTP enrollment request

IF ANY STEP FAILS:
1. Take a screenshot
2. Check MFA routes (apps/auth-server/src/routes/mfa.ts)
3. Check MFA UI pages in apps/bastion-ui/src/pages/
4. Fix code, validate, restart if needed, re-test

NOTE: Full TOTP verification requires a TOTP app or library. This test verifies the
enrollment UI works correctly. Full MFA verification is tested in unit/integration tests.

DONE WHEN: MFA enrollment UI shows QR code and input fields without errors.
```

---

### Step 17: Test — Full Journey Regression

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Complete end-to-end regression — all features in one journey.

This is the final regression test. Execute ALL steps in sequence. If any step fails,
fix the issue before continuing.

STEPS:
1. SIGN OUT (if signed in): Click sign out
   → VERIFY: Redirected to /sign-in

2. SIGN UP: Navigate to /sign-up, create account:
   - Email: regression-{timestamp}@bastion.dev
   - Password: RegressionTest123!
   → VERIFY: Redirected to dashboard with data

3. CHECK DASHBOARD: Verify stats/cards load
   → VERIFY: No error banners or 500 responses

4. CREATE USER: Navigate to /admin/users → Create new user
   - Email: regression-user@bastion.dev
   - Password: RegressionUser123!
   → VERIFY: User appears in list

5. VIEW USER: Click the new user → verify detail page
   → VERIFY: User info displayed correctly

6. CREATE ROLE: Navigate to /admin/roles → Create role "tester"
   → VERIFY: Role appears in list

7. ASSIGN ROLE: Go to user detail → assign "tester" role
   → VERIFY: Role shown on user's profile

8. CREATE CLIENT: Navigate to /admin/clients → Create "Regression App"
   → VERIFY: Client appears in list with details

9. CHECK SESSIONS: Navigate to /admin/sessions
   → VERIFY: Current session visible

10. SIGN OUT: Click sign out
    → VERIFY: Redirected to /sign-in
    → VERIFY: Protected routes blocked

11. SIGN IN: Sign in with the account from step 2
    → VERIFY: Dashboard loads
    → VERIFY: Previously created user, role, client still exist

12. FINAL CHECK: Navigate through all admin pages:
    - /admin/dashboard
    - /admin/users
    - /admin/roles
    - /admin/clients
    - /admin/sessions
    → VERIFY: All pages load without errors

IF ANY STEP FAILS:
1. Take a screenshot and note which step failed
2. Check both auth-server and bastion-ui logs
3. Identify root cause in the code
4. Fix it
5. Run: pnpm typecheck && pnpm lint
6. Restart services if backend changed
7. Resume testing from the failed step

DONE WHEN: All 12 steps complete successfully. The Bastion UI is production-ready.
```

---

## Appendix: Running This PromptBook

```bash
# Start all services first
./scripts/start-services.sh

# Run all steps (fixes first, then tests)
./scripts/run-promptbook-production.sh

# Run only fix prompts (Steps 1-7)
./scripts/run-promptbook-production.sh --fixes-only

# Run only test prompts (Steps 8-17) — services must be running
./scripts/run-promptbook-production.sh --tests-only

# Run a single step
./scripts/run-promptbook-production.sh --step 3

# Check current status
./scripts/run-promptbook-production.sh --status

# Reset all state and start fresh
./scripts/run-promptbook-production.sh --reset

# Retry failed steps
./scripts/run-promptbook-production.sh --retry
```

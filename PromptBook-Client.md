# PromptBook-Client.md — Sample Client Application Using Bastion Auth

> **Purpose:** Build a sample web application + sample API that use Bastion as their
> authentication provider. This validates Bastion works end-to-end from a consumer's perspective.
>
> Executed by `scripts/run-promptbook-client.sh`.
>
> **Section 1 (Steps 1-5):** Build prompts — create the JWKS endpoint, sample-app, and sample-api.
> **Section 2 (Steps 6-10):** Test prompts — browser-based QA via Chrome extension.

---

## Section 1: Build Steps

---

### Step 1: Add JWKS Endpoint to Auth Server

**Goal:** Expose `GET /.well-known/jwks.json` so external services can verify Bastion-issued JWTs using the public key.

**Why:** The `@bastion/auth-sdk` Fastify plugin (`bastionAuthPlugin`) uses `createRemoteJWKSet(jwksUrl)` from jose to verify tokens. Without this endpoint, no external service can verify Bastion tokens.

```
Read AGENTS.md fully. You are the API Agent.

PROBLEM: The auth-server does not expose a JWKS (JSON Web Key Set) endpoint. The token
service already has a getJWKS() method (packages/auth-core/src/tokens/token-service.ts line 203),
but no route serves it. External services using @bastion/auth-sdk's bastionAuthPlugin need
GET /.well-known/jwks.json to verify Bearer tokens.

FIX:
1. Read packages/auth-core/src/tokens/token-service.ts — find the getJWKS() method.
   It returns Result<JWKS, InternalError> where JWKS = { keys: JWK[] }.

2. Read packages/auth-core/src/tokens/signing-keys.ts — find buildJWKS() and exportPublicJWK().

3. Read apps/auth-server/src/server.ts — understand how the tokenService is created in
   resolveServices(). The tokenService is created AFTER infrastructure plugins but BEFORE
   routes are registered. We need to make it available to the JWKS route.

4. The JWKS endpoint needs access to the tokenService. Options:
   a. Decorate fastify with the tokenService (preferred — add fastify.decorate('tokenService', tokenService)
      in resolveServices after creating it)
   b. Or create a deferred pattern similar to DeferredTokenVerifier

5. Add a new route in apps/auth-server/src/routes/health.ts (or a new file
   apps/auth-server/src/routes/well-known.ts):

   GET /.well-known/jwks.json
   - No authentication required (public endpoint)
   - Calls tokenService.getJWKS()
   - Returns the JWKS JSON: { keys: [...] }
   - Cache-Control: public, max-age=3600 (cache for 1 hour)
   - Content-Type: application/json
   - If tokenService is not available, return 503

6. Register the new route in apps/auth-server/src/server.ts (alongside healthRoutes).

7. Add tests:
   - GET /.well-known/jwks.json returns 200 with { keys: [...] }
   - Response contains at least one key with kty: "EC" and crv: "P-256"
   - Response has Cache-Control header
   - Key has kid, use: "sig", alg: "ES256"

CONSTRAINTS:
- The JWKS must only contain PUBLIC keys — never expose the private key
- buildJWKS already handles this (it calls exportPublicJWK)
- Follow existing route patterns in the auth-server
- The endpoint must work without authentication

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm typecheck && pnpm lint

DONE WHEN: curl http://localhost:3000/.well-known/jwks.json returns valid JWKS with ES256 public key.
```

---

### Step 2: Scaffold sample-app

**Goal:** Create the `apps/sample-app/` React SPA with Vite, Tailwind, and all project configuration.

```
Read AGENTS.md fully. You are the Scaffold Agent.

Create a new React SPA at apps/sample-app/ that will demonstrate using Bastion as an
authentication provider. This is a SIMPLE demo app — not a full application.

1. CREATE apps/sample-app/package.json:
   - name: "@bastion/sample-app"
   - private: true
   - type: "module"
   - scripts: dev, build, preview, test, test:unit, test:coverage, lint, typecheck
   - Dependencies:
     "react": "^19.0.0"
     "react-dom": "^19.0.0"
     "react-router": "^7.0.0"
     "react-router-dom": "^7.0.0"
     "zustand": "^5.0.0"
     "@bastion/auth-sdk": "workspace:*"
     "@bastion/auth-types": "workspace:*"
   - DevDependencies:
     "@types/react": "^19.0.0"
     "@types/react-dom": "^19.0.0"
     "@vitejs/plugin-react": "^4.3.0"
     "vite": "^6.0.0"
     "vitest": "^2.1.8"
     "@vitest/coverage-v8": "^2.1.8"
     "@testing-library/react": "^16.1.0"
     "@testing-library/jest-dom": "^6.6.0"
     "jsdom": "^25.0.0"
     "typescript": "^5.6.0"
     "@tailwindcss/vite": "^4.0.0"
     "tailwindcss": "^4.0.0"

2. CREATE apps/sample-app/tsconfig.json:
   - extends "../../tsconfig.base.json"
   - compilerOptions: jsx: "react-jsx", baseUrl: ".", paths: { "@/*": ["./src/*"] }
   - include: ["src"]

3. CREATE apps/sample-app/vite.config.ts:
   - Plugins: react(), tailwindcss()
   - Resolve alias: "@" → "./src"
   - Server port: 5174
   - Proxy:
     "/api" → "http://localhost:3000" (auth-server)
     "/sample-api" → "http://localhost:4000" (sample-api, rewrite /sample-api → /api)

4. CREATE apps/sample-app/index.html:
   - Standard Vite React template, title "Sample App — Bastion Auth Demo"
   - Mount point: <div id="root"></div>
   - Script: <script type="module" src="/src/main.tsx"></script>

5. CREATE apps/sample-app/src/globals.css:
   - @import "tailwindcss";

6. CREATE apps/sample-app/src/config/env.ts:
   - Export VITE_TENANT_ID from import.meta.env (with fallback to empty string)
   - Export VITE_SAMPLE_API_URL (default: "/sample-api")

7. CREATE empty placeholder files:
   - src/main.tsx (just: import './globals.css'; const el = document.getElementById('root');)
   - src/app.tsx (export default function App() { return <div>Sample App</div>; })

8. CREATE apps/sample-app/README.md explaining:
   - This is a sample client demonstrating Bastion auth integration
   - How to run: pnpm --filter @bastion/sample-app dev
   - Prerequisites: auth-server running on :3000, VITE_TENANT_ID env var
   - Architecture: uses @bastion/auth-sdk for all auth operations

9. Run from repo root: pnpm install

VALIDATION:
pnpm --filter @bastion/sample-app typecheck && pnpm --filter @bastion/sample-app lint

DONE WHEN: pnpm --filter @bastion/sample-app dev starts Vite on port 5174 without errors.
```

---

### Step 3: Implement sample-app Auth Layer

**Goal:** Create the authentication layer: SDK client wrapper, API client with 401 interceptor, Zustand auth store, and protected route component.

```
Read AGENTS.md fully. You are the Core Agent.

Implement the auth layer for apps/sample-app/. This app uses @bastion/auth-sdk to
authenticate with Bastion's auth-server.

REFERENCE FILES (read these first for patterns):
- packages/auth-sdk/src/client.ts — the SDK client (createBastionClient)
- packages/auth-sdk/src/types.ts — SDK types (BastionClientConfig, TokenResponse, etc.)
- apps/bastion-ui/src/stores/auth-store.ts — pattern for Zustand auth store
- apps/bastion-ui/src/lib/api-client.ts — pattern for 401 interceptor

1. CREATE apps/sample-app/src/lib/auth-client.ts:
   - Import createBastionClient from @bastion/auth-sdk
   - Read VITE_TENANT_ID from config/env.ts
   - Export a singleton bastionClient instance
   - Config: baseUrl = '' (empty — Vite proxy handles /api routing to :3000),
     tenantId from env

2. CREATE apps/sample-app/src/lib/api-client.ts:
   - A fetch wrapper for calling the sample-api (proxied at /sample-api)
   - Automatically adds Authorization: Bearer <accessToken> header
   - On 401 response: attempt token refresh using bastionClient.refreshTokens()
   - If refresh succeeds: update auth store, retry original request with new token
   - If refresh fails: sign out (clear state, redirect to /sign-in)
   - Handle concurrent 401s with a promise lock (only one refresh at a time)
   - Export: apiGet(path), apiPost(path, body), apiDelete(path)

3. CREATE apps/sample-app/src/stores/auth-store.ts:
   - Zustand store with persist middleware (sessionStorage for tab persistence)
   - State: accessToken, refreshToken, user (decoded JWT claims: sub, email, displayName, tenantId, exp)
   - Actions:
     signIn(email, password) → calls bastionClient.signIn(), stores tokens, decodes JWT
     signUp(email, password, displayName) → calls bastionClient.signUp(), stores tokens, decodes JWT
     signOut() → calls bastionClient.logout() (best-effort), clears all state
     refreshSession() → calls bastionClient.refreshTokens(), updates tokens
     initialize() → check sessionStorage, if refreshToken exists attempt silent refresh
   - Helper: decodeJwtPayload(token) → parse base64url JWT payload for user claims
   - isAuthenticated computed from accessToken !== null

4. CREATE apps/sample-app/src/components/protected-route.tsx:
   - If not authenticated, redirect to /sign-in (use Navigate from react-router)
   - If authenticated, render children (Outlet)

5. ADD unit tests:
   - apps/sample-app/src/stores/auth-store.test.ts:
     - signIn stores tokens and decoded user
     - signOut clears all state
     - decodeJwtPayload correctly parses JWT claims
   - apps/sample-app/src/lib/api-client.test.ts:
     - Adds Authorization header to requests
     - On 401 attempts refresh and retries
     - On refresh failure calls signOut

CONSTRAINTS:
- Use @bastion/auth-sdk createBastionClient for ALL auth operations
- The SDK sends x-tenant-id header automatically
- Do NOT use localStorage — use sessionStorage for token persistence
- Tokens in memory are the primary store; sessionStorage is for tab reload only
- Never expose refresh tokens in logs or error messages

VALIDATION:
pnpm --filter @bastion/sample-app test && pnpm --filter @bastion/sample-app typecheck && pnpm --filter @bastion/sample-app lint

DONE WHEN: Auth store works, API client handles 401 refresh, unit tests pass.
```

---

### Step 4: Implement sample-app Pages

**Goal:** Create the UI pages: sign-in, sign-up, dashboard (JWT claims viewer), profile, and the app router.

```
Read AGENTS.md fully. You are the UI Agent.

Implement the pages for apps/sample-app/. Keep styling minimal — plain Tailwind, no
component library. This is a demo app showing Bastion auth integration.

REFERENCE: Read apps/sample-app/src/stores/auth-store.ts (created in Step 3) to understand
the auth store API.

1. CREATE apps/sample-app/src/components/layout.tsx:
   - Simple nav bar with:
     Left: "Sample App" title, links to Dashboard and Profile
     Right: User email (from auth store) + Sign Out button
   - Uses Tailwind: bg-white shadow, flex layout
   - Wraps children in main content area with padding
   - Contains an <Outlet /> for nested routes

2. CREATE apps/sample-app/src/pages/sign-in.tsx:
   - Centered card with "Sign In" heading
   - Form fields: email (type=email), password (type=password)
   - Submit button: calls authStore.signIn(email, password)
   - On success: navigate to /dashboard using react-router
   - On error: show error message (from BastionApiError)
   - Link to /sign-up: "Don't have an account? Sign up"
   - Loading state while signing in (disable button, show spinner text)

3. CREATE apps/sample-app/src/pages/sign-up.tsx:
   - Centered card with "Sign Up" heading
   - Form fields: email, password, displayName
   - Submit: calls authStore.signUp(email, password, displayName)
   - On success: navigate to /dashboard
   - On error: show error message
   - Link to /sign-in: "Already have an account? Sign in"

4. CREATE apps/sample-app/src/pages/dashboard.tsx (PROTECTED):
   - "Dashboard" heading
   - "Token Claims" section — a table or card grid showing decoded JWT fields:
     sub, email, display_name, tenant_id, iat (formatted date), exp (formatted date)
   - "Token Expiry" section — a live countdown showing time until access token expires
     (calculate from exp claim, update every second with setInterval)
   - "Raw Token" section — collapsible/expandable showing the raw JWT string (truncated)
   - Uses Tailwind: clean card layout with bg-gray-50 sections

5. CREATE apps/sample-app/src/pages/profile.tsx (PROTECTED):
   - "Profile" heading
   - On mount: fetch user info from sample-api at /sample-api/api/me using the api-client
   - Show loading state while fetching
   - On success: display all returned fields in a card (JSON formatted)
   - On error: show error message with "Note: sample-api must be running on port 4000"
   - Also show a "Notes" section that fetches /sample-api/api/notes and displays mock data

6. CREATE apps/sample-app/src/app.tsx:
   - React Router setup:
     Public routes (no auth required):
       /sign-in → SignIn page
       /sign-up → SignUp page
       / → redirect to /dashboard
     Protected routes (wrapped in ProtectedRoute + Layout):
       /dashboard → Dashboard page
       /profile → Profile page
     Catch-all → redirect to /dashboard

7. UPDATE apps/sample-app/src/main.tsx:
   - Import globals.css
   - Import BrowserRouter from react-router-dom
   - Render: <BrowserRouter><App /></BrowserRouter>
   - Call authStore.initialize() to restore session from sessionStorage

CONSTRAINTS:
- Use plain HTML form elements styled with Tailwind — no form library needed
- Keep pages under 150 lines each
- Use useState for local form state, auth store for global state
- Handle loading and error states in every page
- All pages should look clean and professional with minimal Tailwind

VALIDATION:
pnpm --filter @bastion/sample-app build && pnpm --filter @bastion/sample-app typecheck && pnpm --filter @bastion/sample-app lint

DONE WHEN: All pages render, router works, sign-in/sign-up forms submit to auth store.
```

---

### Step 5: Create sample-api

**Goal:** Create a tiny Fastify server that uses `bastionAuthPlugin` to verify Bastion-issued tokens and serve protected endpoints.

```
Read AGENTS.md fully. You are the API Agent.

Create a minimal Fastify API server at apps/sample-api/ that demonstrates server-side
token verification using Bastion's @bastion/auth-sdk.

REFERENCE FILES (read these first):
- packages/auth-sdk/src/middleware/fastify-auth.ts — the bastionAuthPlugin
- packages/auth-sdk/src/types.ts — FastifyAuthPluginOptions type

1. CREATE apps/sample-api/package.json:
   - name: "@bastion/sample-api"
   - private: true
   - type: "module"
   - scripts: dev ("tsx watch src/server.ts"), build, test, typecheck, lint
   - Dependencies:
     "fastify": "^5.0.0"
     "@fastify/cors": "^10.0.0"
     "@bastion/auth-sdk": "workspace:*"
   - DevDependencies:
     "typescript": "^5.6.0"
     "tsx": "^4.0.0"
     "vitest": "^2.1.8"

2. CREATE apps/sample-api/tsconfig.json:
   - extends "../../tsconfig.base.json"
   - compilerOptions: outDir: "dist", rootDir: "src"
   - include: ["src"]

3. CREATE apps/sample-api/src/config/env.ts:
   - PORT: number (default 4000)
   - AUTH_SERVER_URL: string (default "http://localhost:3000")
   - JWKS_URL: string (default "http://localhost:3000/.well-known/jwks.json")
   - JWT_ISSUER: string (default "bastion")
   - JWT_AUDIENCE: string (default "bastion-api")
   - Read from process.env with defaults

4. CREATE apps/sample-api/src/routes/me.ts:
   - FastifyPluginAsync
   - GET /api/me — returns the JWT claims from request.bastionUser:
     { sub, email, display_name, tenant_id, scopes, iat, exp }
   - If bastionUser is undefined, return 401

5. CREATE apps/sample-api/src/routes/notes.ts:
   - FastifyPluginAsync
   - GET /api/notes — returns mock data:
     [
       { id: "1", title: "Getting Started", content: "This is a protected note from the sample API." },
       { id: "2", title: "Authentication", content: "Your request was verified using Bastion's JWKS endpoint." },
       { id: "3", title: "Token Info", content: "Token issued for user: {sub}" }
     ]
   - Replace {sub} with actual request.bastionUser.sub

6. CREATE apps/sample-api/src/server.ts:
   - Create Fastify instance with logger: true
   - Register @fastify/cors with origin: ["http://localhost:5174"] (sample-app)
   - Register bastionAuthPlugin from @bastion/auth-sdk/fastify:
     jwksUrl: env.JWKS_URL
     issuer: env.JWT_ISSUER
     audience: env.JWT_AUDIENCE
   - Register meRoute and notesRoute
   - Listen on env.PORT (default 4000), host "0.0.0.0"
   - Log: "Sample API listening on http://localhost:{port}"

7. CREATE apps/sample-api/README.md:
   - Purpose: demonstrates server-side Bastion token verification
   - How to run: pnpm --filter @bastion/sample-api dev
   - Prerequisites: auth-server on :3000 with JWKS endpoint
   - Endpoints: GET /api/me, GET /api/notes
   - All endpoints require Authorization: Bearer <token>

8. Add basic tests:
   - Create apps/sample-api/tests/unit/routes.test.ts
   - Test that /api/me returns user claims when authenticated
   - Test that /api/notes returns mock notes with user's sub
   - Mock the bastionAuthPlugin to inject a test user

CONSTRAINTS:
- Use bastionAuthPlugin from @bastion/auth-sdk/fastify — do NOT implement JWT verification manually
- The plugin verifies ALL routes — no public endpoints on this API
- Keep it tiny: ~50 lines for server.ts, ~15 lines per route
- Read the JWT_ISSUER from auth-server config to match: check what value tokenService uses
  (likely "bastion" or the issuer from config.token.issuer)

VALIDATION:
pnpm --filter @bastion/sample-api test && pnpm --filter @bastion/sample-api typecheck && pnpm lint

DONE WHEN: sample-api starts, verifies tokens from auth-server, serves /api/me and /api/notes.
```

---

## Section 2: Browser Tests

> All tests require: auth-server (:3000), sample-app (:5174), and sample-api (:4000) running.
> Docker infrastructure must be up (Postgres, Valkey, OpenFGA).

---

### Step 6: Test — Sign-Up Flow

```
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

Read AGENTS.md before starting.

TEST CASE: Sign up for a new account and verify the dashboard shows JWT claims.

STEPS:
1. Navigate to http://localhost:5174/sign-up
   → VERIFY: Sign-up form visible with email, password, and display name fields

2. Fill in the form:
   - Email: sampleuser-$(date +%s)@bastion.dev
   - Password: SamplePass123!
   - Display Name: Sample User
   Click submit
   → VERIFY: No error messages
   → VERIFY: Redirected to /dashboard

3. Check the dashboard content
   → VERIFY: "Token Claims" section shows:
     - sub: a UUID
     - email: the email entered
     - tenant_id: a UUID
     - exp: a future timestamp
   → VERIFY: Token expiry countdown is visible and counting down

IF ANY STEP FAILS:
1. Take a screenshot
2. Check auth-server logs: read /tmp/auth-server.log (last 50 lines)
3. Check browser console for errors
4. Read apps/sample-app/src/ to identify the issue
5. Fix the code
6. Run: pnpm typecheck && pnpm lint
7. Restart services if backend changed
8. Re-test

DONE WHEN: Sign-up succeeds, dashboard shows decoded JWT claims with live expiry countdown.
```

---

### Step 7: Test — Sign-Out and Route Guard

```
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

TEST CASE: Sign out and verify protected routes redirect to sign-in.

STEPS:
1. Confirm you're on the dashboard (from Step 6)
   → VERIFY: Dashboard with JWT claims visible

2. Click the "Sign Out" button in the nav bar
   → VERIFY: Redirected to /sign-in
   → VERIFY: No error messages

3. Navigate to http://localhost:5174/dashboard
   → VERIFY: Redirected to /sign-in (route guard works)

4. Navigate to http://localhost:5174/profile
   → VERIFY: Also redirected to /sign-in

IF ANY STEP FAILS: fix code, validate, re-test.
DONE WHEN: Sign-out clears state, protected routes redirect to sign-in.
```

---

### Step 8: Test — Sign-In Flow

```
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

TEST CASE: Sign in with the account created in Step 6.

STEPS:
1. Navigate to http://localhost:5174/sign-in
   → VERIFY: Sign-in form visible

2. Enter credentials from Step 6 (check logs/promptbook-client/client-step-06-test-signup.log for the email). Password: SamplePass123!
   → VERIFY: No error messages
   → VERIFY: Redirected to /dashboard
   → VERIFY: JWT claims visible, email matches

3. Navigate to /profile
   → VERIFY: Profile page loads (may show error if sample-api is not running — that's OK for this step)

IF ANY STEP FAILS: check auth-server logs, fix code, validate, re-test.
DONE WHEN: Sign-in succeeds, dashboard shows correct user data.
```

---

### Step 9: Test — Profile Page and Sample API

```
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

TEST CASE: Profile page fetches data from sample-api and displays user info + notes.

PRECONDITION: Signed in, sample-api running on port 4000.

STEPS:
1. Verify sample-api is reachable:
   First check if it's running. If not, read apps/sample-api/src/server.ts
   and start it with: pnpm --filter @bastion/sample-api dev

2. Navigate to http://localhost:5174/profile
   → VERIFY: Page loads without errors

3. Check "User Info" section
   → VERIFY: Shows user claims from /sample-api/api/me (sub, email, tenant_id)
   → VERIFY: This data came from the sample-api verifying the JWT via JWKS

4. Check "Notes" section
   → VERIFY: Shows mock notes from /sample-api/api/notes
   → VERIFY: At least one note references the current user's sub

IF ANY STEP FAILS:
1. Check if sample-api is running (curl http://localhost:4000/api/me -H "Authorization: Bearer <token>")
2. Check if JWKS endpoint works (curl http://localhost:3000/.well-known/jwks.json)
3. Check Vite proxy config for /sample-api → localhost:4000
4. Fix code, restart services, re-test

DONE WHEN: Profile page shows user info from sample-api, notes section loads mock data.
```

---

### Step 10: Test — Full Regression

```
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

TEST CASE: Complete end-to-end regression of the sample application.

STEPS:
1. SIGN OUT (if signed in): Click sign out
   → VERIFY: Redirected to /sign-in

2. SIGN UP: Navigate to /sign-up, create account:
   - Email: regression-$(date +%s)@bastion.dev
   - Password: RegressionTest123!
   - Display Name: Regression Tester
   → VERIFY: Redirected to /dashboard

3. CHECK DASHBOARD:
   → VERIFY: JWT claims table shows sub, email, tenant_id, exp
   → VERIFY: Expiry countdown is counting down

4. CHECK PROFILE: Navigate to /profile
   → VERIFY: User info loads from sample-api /api/me
   → VERIFY: Notes load from sample-api /api/notes

5. SIGN OUT: Click sign out
   → VERIFY: Redirected to /sign-in
   → VERIFY: /dashboard redirects to /sign-in

6. SIGN IN: Sign in with step 2 credentials
   → VERIFY: Dashboard loads with same user data

7. NAVIGATE: Click through all pages (dashboard, profile)
   → VERIFY: All pages load without errors

IF ANY STEP FAILS:
1. Note which step failed and take a screenshot
2. Check auth-server and sample-api logs
3. Fix the root cause
4. Run: pnpm typecheck && pnpm lint
5. Restart services if needed
6. Resume from the failed step

DONE WHEN: All 7 steps pass. Sample app successfully uses Bastion for authentication.
```

---

## Appendix: Running This PromptBook

```bash
# Start infrastructure
./scripts/start-services.sh

# Also start sample-app and sample-api (after build steps):
pnpm --filter @bastion/sample-app dev &
pnpm --filter @bastion/sample-api dev &

# Run all steps
./scripts/run-promptbook-client.sh

# Run only build prompts (Steps 1-5)
./scripts/run-promptbook-client.sh --build-only

# Run only test prompts (Steps 6-10) — services must be running
./scripts/run-promptbook-client.sh --tests-only

# Run a single step
./scripts/run-promptbook-client.sh --step 3

# Check status
./scripts/run-promptbook-client.sh --status

# Reset and start fresh
./scripts/run-promptbook-client.sh --reset
```

### Environment Variables

The sample-app needs `VITE_TENANT_ID` set to a valid tenant UUID. Get it from:
- The bastion-ui admin panel (Tenants page)
- Or the auth-server database
- Or set it in `apps/sample-app/.env`: `VITE_TENANT_ID=19a1a4be-6ca4-4ecc-a2ef-e5ece70985ef`

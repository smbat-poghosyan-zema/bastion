# PromptBook-UI.md — Bastion Admin Dashboard & Auth UI

> Build prompts for `apps/bastion-ui/` — a Vite + React SPA with shadcn/ui + Tailwind.
> Executed by `scripts/run-promptbook-ui.sh`.

---

## Step 0: Cleanup + Project Scaffold

```
Read AGENTS.md fully. You are the Scaffold Agent building the Bastion UI.

IMPORTANT: Do NOT create a login-ui app. We are creating apps/bastion-ui/ which combines
both the admin dashboard AND the login/auth pages into a single React SPA.

1. DELETE apps/admin-api/ entirely (it's an unused stub — all admin routes live in auth-server).
   Remove any references to @bastion/admin-api from root package.json, turbo.json, or pnpm-workspace.yaml.

2. CREATE apps/bastion-ui/ with the following structure:

   apps/bastion-ui/
   ├── index.html
   ├── package.json
   ├── tsconfig.json
   ├── tsconfig.node.json
   ├── vite.config.ts
   ├── vitest.config.ts
   ├── postcss.config.js
   ├── components.json
   ├── .eslintrc.cjs
   ├── README.md
   ├── public/
   │   └── favicon.svg
   └── src/
       ├── main.tsx
       ├── app.tsx
       ├── globals.css
       └── vite-env.d.ts

3. package.json (@bastion/bastion-ui, private:true, type:module):
   Dependencies:
     "@bastion/auth-types": "workspace:*"
     "react": "^19.0.0"
     "react-dom": "^19.0.0"
     "react-router": "^7.0.0"
     "react-router-dom": "^7.0.0"
     "zustand": "^5.0.0"
     "react-hook-form": "^7.54.0"
     "@hookform/resolvers": "^3.9.0"
     "zod": "^3.23.0"
     "@tanstack/react-query": "^5.62.0"
     "clsx": "^2.1.0"
     "tailwind-merge": "^2.6.0"
     "class-variance-authority": "^0.7.0"
     "lucide-react": "^0.468.0"
     "sonner": "^1.7.0"
     "qrcode.react": "^4.2.0"
     "@radix-ui/react-slot": "^1.1.0"
     "@radix-ui/react-dialog": "^1.1.0"
     "@radix-ui/react-dropdown-menu": "^2.1.0"
     "@radix-ui/react-label": "^2.1.0"
     "@radix-ui/react-tabs": "^1.1.0"
     "@radix-ui/react-separator": "^1.1.0"
     "@radix-ui/react-alert-dialog": "^1.1.0"
     "@radix-ui/react-select": "^2.1.0"
     "@radix-ui/react-checkbox": "^1.1.0"
     "@radix-ui/react-switch": "^1.1.0"
     "@radix-ui/react-avatar": "^1.1.0"
     "@radix-ui/react-tooltip": "^1.1.0"
     "@radix-ui/react-popover": "^1.1.0"

   DevDependencies:
     "@types/react": "^19.0.0"
     "@types/react-dom": "^19.0.0"
     "@vitejs/plugin-react": "^4.3.0"
     "vite": "^6.0.0"
     "vitest": "^2.1.8"
     "@vitest/coverage-v8": "^2.1.8"
     "@testing-library/react": "^16.1.0"
     "@testing-library/jest-dom": "^6.6.0"
     "@testing-library/user-event": "^14.5.0"
     "jsdom": "^25.0.0"
     "msw": "^2.7.0"
     "tailwindcss": "^4.0.0"
     "@tailwindcss/vite": "^4.0.0"
     "autoprefixer": "^10.4.0"
     "typescript": "^5.7.2"
     "eslint": "^8.57.0"
     "eslint-plugin-react-hooks": "^5.0.0"
     "eslint-plugin-react-refresh": "^0.4.0"
     "@typescript-eslint/eslint-plugin": "^8.18.0"
     "@typescript-eslint/parser": "^8.18.0"

   Scripts:
     "dev": "vite"
     "build": "tsc -b && vite build"
     "preview": "vite preview"
     "test": "vitest run"
     "test:unit": "vitest run"
     "test:coverage": "vitest run --coverage"
     "lint": "eslint src/"
     "lint:fix": "eslint src/ --fix"
     "typecheck": "tsc --noEmit"

4. tsconfig.json — extends ../../tsconfig.base.json but OVERRIDES for Vite:
   {
     "extends": "../../tsconfig.base.json",
     "compilerOptions": {
       "target": "ES2023",
       "lib": ["ES2023", "DOM", "DOM.Iterable"],
       "module": "ESNext",
       "moduleResolution": "Bundler",
       "jsx": "react-jsx",
       "noEmit": true,
       "baseUrl": ".",
       "paths": { "@/*": ["./src/*"] }
     },
     "include": ["src"],
     "references": [{ "path": "./tsconfig.node.json" }]
   }

   tsconfig.node.json:
   {
     "compilerOptions": {
       "target": "ES2023",
       "module": "ESNext",
       "moduleResolution": "Bundler",
       "allowImportingTsExtensions": true,
       "noEmit": true,
       "strict": true,
       "isolatedModules": true
     },
     "include": ["vite.config.ts", "vitest.config.ts"]
   }

5. vite.config.ts:
   - @vitejs/plugin-react
   - @tailwindcss/vite plugin
   - resolve.alias: "@" → "./src"
   - server.proxy: "/api" → "http://localhost:3000" (changeOrigin: true)
   - build.outDir: "dist"

6. vitest.config.ts:
   - environment: "jsdom"
   - setupFiles: ["./src/tests/setup.ts"]
   - coverage: provider "v8", thresholds: statements 90, branches 85, functions 90, lines 90
   - globals: true

7. .eslintrc.cjs — extends root config, adds react-hooks and react-refresh plugins.

8. postcss.config.js with tailwindcss and autoprefixer.

9. components.json (shadcn/ui config):
   {
     "$schema": "https://ui.shadcn.com/schema.json",
     "style": "new-york",
     "rsc": false,
     "tsx": true,
     "tailwind": {
       "config": "tailwind.config.ts",
       "css": "src/globals.css",
       "baseColor": "zinc",
       "cssVariables": true
     },
     "aliases": {
       "components": "@/components",
       "utils": "@/lib/utils"
     }
   }

10. src/globals.css — Tailwind v4 imports (@import "tailwindcss") + shadcn CSS variables for
    light and dark themes (zinc base). Include :root and .dark color definitions.
    Use the standard shadcn/ui CSS variable setup with --background, --foreground,
    --card, --primary, --secondary, --muted, --accent, --destructive, --border,
    --input, --ring, --sidebar-* variables.

11. src/lib/utils.ts:
    ```typescript
    import { clsx, type ClassValue } from 'clsx';
    import { twMerge } from 'tailwind-merge';
    export function cn(...inputs: ClassValue[]): string {
      return twMerge(clsx(inputs));
    }
    ```

12. Create shadcn-style UI components manually in src/components/ui/ (since we can't run
    the shadcn CLI). Create these components following shadcn/ui patterns with Radix primitives:
    - button.tsx (variants: default, destructive, outline, secondary, ghost, link; sizes: default, sm, lg, icon)
    - input.tsx
    - label.tsx
    - card.tsx (Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter)
    - badge.tsx (variants: default, secondary, destructive, outline)
    - separator.tsx
    - table.tsx (Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption)
    - dialog.tsx (Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter)
    - alert-dialog.tsx (for delete confirmations)
    - dropdown-menu.tsx
    - select.tsx
    - checkbox.tsx
    - switch.tsx
    - tabs.tsx (Tabs, TabsList, TabsTrigger, TabsContent)
    - avatar.tsx
    - tooltip.tsx
    - sheet.tsx (for mobile sidebar)
    - form.tsx (React Hook Form + shadcn integration using FormField, FormItem, FormLabel, FormControl, FormMessage, FormDescription)
    - skeleton.tsx (for loading states)
    - popover.tsx

    IMPORTANT: Each component must use forwardRef, cn() for className merging, and cva() for variants.
    Follow the exact shadcn/ui component API so any shadcn docs/examples work with our components.

13. src/main.tsx — renders <App /> into #root.
14. src/app.tsx — for now just renders a "Bastion" heading (routes come in Step 1).
15. src/vite-env.d.ts — Vite client types reference.
16. src/tests/setup.ts — imports @testing-library/jest-dom/vitest.
17. public/favicon.svg — simple shield icon SVG.

18. Create a trivial test: src/tests/unit/app.test.tsx that renders <App /> and checks it mounts.

19. README.md explaining the app's purpose, how to run dev/build/test.

After creating everything:
  pnpm install
  pnpm --filter @bastion/bastion-ui typecheck
  pnpm --filter @bastion/bastion-ui lint
  pnpm --filter @bastion/bastion-ui build
  pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes with zero errors.
```

---

## Step 1: API Client + Auth Store + Routing + Layouts

```
Read AGENTS.md. You are the Core Agent building the API layer, auth state, routing,
and layout components for @bastion/bastion-ui.

The auth-server API is at /api/v1/ with these endpoints:

AUTH (public except logout):
  POST /api/v1/auth/sign-in         body: { email, password }            → SignInResult (token OR mfa challenge)
  POST /api/v1/auth/sign-up         body: { email, password, displayName } → TokenResponse
  POST /api/v1/auth/refresh          body: { refreshToken }               → TokenResponse
  POST /api/v1/auth/revoke           body: { token, tokenTypeHint? }      → { success }
  POST /api/v1/auth/logout           body: { refreshToken? }              → { success } (requires Bearer)
  POST /api/v1/auth/password-reset/request  body: { email }              → { message }
  POST /api/v1/auth/password-reset/confirm  body: { token, newPassword } → { message }
  POST /api/v1/auth/verify-email     body: { token }                     → { message }

MFA:
  GET  /api/v1/mfa/status            → { totpEnabled, backupCodesEnabled, backupCodesRemaining } (requires Bearer)
  POST /api/v1/mfa/totp/enroll       body: { accountName }    → { secret, uri, enrollmentToken } (requires Bearer)
  POST /api/v1/mfa/totp/verify       body: { enrollmentToken, code }     → { message } (requires Bearer)
  DELETE /api/v1/mfa/totp            → { message } (requires Bearer)
  POST /api/v1/mfa/backup-codes      → { codes: string[] } (requires Bearer)
  POST /api/v1/mfa/verify            body: { mfaChallengeToken, method, code } → TokenResponse (public)

SESSIONS (all require Bearer):
  GET    /api/v1/sessions             → { sessions: Session[] }
  GET    /api/v1/sessions/:sessionId  → { session: Session }
  DELETE /api/v1/sessions/:sessionId  → { success }
  DELETE /api/v1/sessions             → { destroyed: number }

ADMIN (all require Bearer + x-tenant-id + OpenFGA permission):
  POST   /api/v1/admin/users          body: AdminCreateUserRequest    → { data: User }
  GET    /api/v1/admin/users           query: ?page=1&limit=20        → PaginatedResponse<User>
  GET    /api/v1/admin/users/:id       → { data: User }
  PATCH  /api/v1/admin/users/:id       body: AdminUpdateUserRequest   → { data: User }
  DELETE /api/v1/admin/users/:id       → { success }
  GET    /api/v1/admin/users/:id/roles → { data: Role[] }
  POST   /api/v1/admin/tenants         body: AdminCreateTenantRequest → { data: Tenant }
  GET    /api/v1/admin/tenants/:id     → { data: Tenant }
  DELETE /api/v1/admin/tenants/:id     → { success }
  POST   /api/v1/admin/clients         body: AdminCreateClientRequest → { data: ClientApp }
  GET    /api/v1/admin/clients         → { data: ClientApp[] }
  GET    /api/v1/admin/clients/:id     → { data: ClientApp }
  DELETE /api/v1/admin/clients/:id     → { success }
  POST   /api/v1/admin/roles           body: { name, description }    → { data: Role }
  GET    /api/v1/admin/roles           → { data: Role[] }
  GET    /api/v1/admin/roles/:id       → { data: Role }
  DELETE /api/v1/admin/roles/:id       → { success }
  POST   /api/v1/admin/roles/assign    body: { userId, roleId }       → { success }
  POST   /api/v1/admin/roles/remove    body: { userId, roleId }       → { success }
  POST   /api/v1/admin/permissions     body: { name, description, resource, action } → { data: Permission }

All authenticated endpoints require: Authorization: Bearer <accessToken>
All tenant-scoped endpoints require: x-tenant-id: <uuid>

Types are importable from @bastion/auth-types:
  signInRequestSchema, signUpRequestSchema, refreshTokenRequestSchema, revokeTokenRequestSchema,
  logoutRequestSchema, adminCreateUserRequestSchema, adminUpdateUserRequestSchema,
  adminCreateTenantRequestSchema, adminCreateClientRequestSchema, adminAssignRoleRequestSchema,
  paginationSchema, signInResultSchema, tokenResponseSchema, userInfoResponseSchema,
  errorResponseSchema, mfaVerifyRequestSchema, totpEnrollRequestSchema, totpVerifyEnrollRequestSchema,
  totpEnrollResponseSchema, mfaStatusResponseSchema, backupCodesResponseSchema
  + all inferred types (SignInRequest, TokenResponse, UserInfoResponse, ErrorResponse, etc.)

BUILD THE FOLLOWING:

1. src/config/env.ts:
   - Read VITE_API_BASE_URL (default: empty string, so Vite proxy /api works)
   - Read VITE_TENANT_ID (required for multi-tenant requests)
   - Export a typed config object.

2. src/lib/api-client.ts:
   - Create a typed fetch wrapper with methods: get<T>, post<T>, patch<T>, del<T>.
   - Automatically inject headers:
     - "Content-Type: application/json"
     - "x-tenant-id" from config
     - "Authorization: Bearer <token>" from auth store (if available)
   - On 401 response: attempt silent refresh via POST /api/v1/auth/refresh.
     Use a deduplicated refresh promise (only one refresh at a time).
     If refresh succeeds, retry the original request. If refresh fails, clear auth and redirect to /sign-in.
   - signIn/signUp/refresh calls must NOT inject the Authorization header.
   - Parse error responses into a typed ApiError class with code, message, statusCode, details.
   - Export the apiClient instance.

3. src/stores/auth-store.ts (Zustand):
   interface AuthState {
     accessToken: string | null;
     refreshToken: string | null;
     user: UserInfoResponse | null;  // from @bastion/auth-types
     isAuthenticated: boolean;
     isLoading: boolean;
     mfaPending: { mfaChallengeToken: string; availableMethods: string[] } | null;
     // Actions
     signIn(email: string, password: string): Promise<void>;
     signUp(email: string, password: string, displayName: string): Promise<void>;
     signOut(): Promise<void>;
     refreshSession(): Promise<boolean>;
     fetchUser(): Promise<void>;
     setMfaPending(challenge: MFAChallengeResponse | null): void;
     completeMfa(mfaChallengeToken: string, method: string, code: string): Promise<void>;
     clearAuth(): void;
     initialize(): Promise<void>;
   }

   - signIn: POST /api/v1/auth/sign-in. If response has mfaRequired:true, set mfaPending. Else store tokens + fetchUser.
   - signUp: POST /api/v1/auth/sign-up. Store tokens + fetchUser.
   - signOut: POST /api/v1/auth/logout (if authenticated), then clearAuth.
   - refreshSession: POST /api/v1/auth/refresh with stored refreshToken. Return true/false.
   - fetchUser: GET /api/v1/auth/userinfo (this is missing from auth-server, skip for now and use decoded JWT claims or a stub).
     NOTE: auth-server does NOT have a /auth/userinfo endpoint. For now store user info
     from the sign-up response or decode the accessToken JWT to get sub/email.
   - initialize: on app load, if refreshToken exists in memory, try refreshSession. (Tokens are in memory only — lost on page reload.)
   - completeMfa: POST /api/v1/mfa/verify, store returned tokens + fetchUser.

4. src/hooks/use-auth.ts — simple wrapper: export function useAuth() { return useAuthStore(); }

5. src/services/ — create typed API service files:
   - auth-api.ts: signIn, signUp, refreshTokens, revokeToken, logout, requestPasswordReset, confirmPasswordReset, verifyEmail
   - mfa-api.ts: getStatus, enrollTOTP, verifyTOTPEnrollment, disableTOTP, generateBackupCodes, verifyMFA
   - users-api.ts: listUsers, getUser, createUser, updateUser, deleteUser, getUserRoles, assignRole, removeRole
   - tenants-api.ts: createTenant, getTenant, deleteTenant
   - clients-api.ts: listClients, getClient, createClient, deleteClient
   - roles-api.ts: listRoles, getRole, createRole, deleteRole, createPermission
   - sessions-api.ts: listSessions, getSession, revokeSession, revokeAllSessions

   Each function uses apiClient and returns typed data. Do NOT use @bastion/auth-sdk directly.

6. src/components/layout/auth-layout.tsx:
   - Centered layout with a max-width card on a subtle gradient/pattern background.
   - Shows Bastion logo/shield icon at top, renders children in a Card.
   - Used for sign-in, sign-up, MFA, password reset pages.

7. src/components/layout/admin-layout.tsx:
   - Sidebar + topbar + main content area using Outlet.
   - Sidebar collapsed state on mobile (Sheet).
   - Responsive: sidebar collapses to hamburger menu on mobile.

8. src/components/layout/sidebar.tsx:
   - Navigation links with lucide-react icons:
     - Dashboard (LayoutDashboard)
     - Users (Users)
     - Tenants (Building2)
     - Clients (AppWindow)
     - Roles (Shield)
     - Sessions (MonitorSmartphone)
     - Settings (Settings) — for MFA management
   - Active state highlighting based on current route.
   - Bastion logo/name at top. Collapse/expand toggle.

9. src/components/layout/topbar.tsx:
   - Breadcrumbs showing current route.
   - Right side: theme toggle (Sun/Moon icon), user avatar + name dropdown, logout button.

10. src/components/layout/protected-route.tsx:
    - Reads auth store. If isLoading, show a centered spinner.
    - If not isAuthenticated, Navigate to /sign-in.
    - Otherwise render <Outlet />.

11. src/components/shared/:
    - data-table.tsx: Reusable table wrapper using shadcn Table component.
      Props: columns (header + accessor + cell renderer), data, isLoading (skeleton rows),
      pagination (page, totalPages, onPageChange), emptyMessage.
    - page-header.tsx: Title + description + optional action button (e.g. "Create User").
    - confirm-dialog.tsx: AlertDialog wrapper for destructive actions. Props: title, description, onConfirm, variant.
    - loading-spinner.tsx: Simple SVG spinner component.
    - empty-state.tsx: Icon + title + description for empty lists.
    - theme-toggle.tsx: Toggle between light/dark using localStorage + document.documentElement.classList.
    - error-boundary.tsx: React error boundary with fallback UI.

12. src/app.tsx — React Router v7 with createBrowserRouter:
    Routes:
    /                                    → redirect to /admin/dashboard (if auth) or /sign-in
    /sign-in                             → AuthLayout > SignInPage
    /sign-up                             → AuthLayout > SignUpPage
    /password-reset                      → AuthLayout > PasswordResetRequestPage
    /password-reset/confirm              → AuthLayout > PasswordResetConfirmPage
    /verify-email                        → AuthLayout > EmailVerifyPage
    /mfa/challenge                       → AuthLayout > MfaChallengePage
    /mfa/enroll                          → ProtectedRoute > AuthLayout > MfaEnrollPage
    /admin                               → ProtectedRoute > AdminLayout
      /admin/dashboard                   → DashboardPage
      /admin/users                       → UsersListPage
      /admin/users/new                   → UserCreatePage
      /admin/users/:id                   → UserDetailPage
      /admin/tenants                     → TenantsListPage
      /admin/tenants/new                 → TenantCreatePage
      /admin/tenants/:id                 → TenantDetailPage
      /admin/clients                     → ClientsListPage
      /admin/clients/new                 → ClientCreatePage
      /admin/clients/:id                 → ClientDetailPage
      /admin/roles                       → RolesListPage
      /admin/roles/new                   → RoleCreatePage
      /admin/roles/:id                   → RoleDetailPage
      /admin/sessions                    → SessionsListPage
      /admin/settings/mfa                → MfaSettingsPage
    *                                    → 404 NotFoundPage

    For pages that don't exist yet, create placeholder components that render the page title.
    Wrap the RouterProvider in QueryClientProvider (TanStack Query) and a Toaster (sonner).

13. src/main.tsx:
    - Import globals.css.
    - Render App with StrictMode.
    - Call authStore.getState().initialize() before rendering (or use a loading state).

14. Create tests:
    - src/tests/unit/lib/api-client.test.ts: mock fetch, test header injection, test 401 refresh retry, test error parsing.
    - src/tests/unit/stores/auth-store.test.ts: test signIn sets tokens, test MFA pending flow, test signOut clears state, test refreshSession.
    - src/tests/unit/components/protected-route.test.tsx: test redirect when not authenticated, test render when authenticated.
    - src/tests/mocks/handlers.ts: MSW handlers for auth endpoints.
    - src/tests/mocks/server.ts: setupServer for MSW.

After creating everything:
  pnpm --filter @bastion/bastion-ui typecheck
  pnpm --filter @bastion/bastion-ui lint
  pnpm --filter @bastion/bastion-ui build
  pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

## Step 2: Login/Auth Pages

```
Read AGENTS.md. You are the UI Agent building login and authentication pages for @bastion/bastion-ui.

The auth store, api client, services, layouts, and routing are already set up.
You are implementing the actual page components and forms.

Zod schemas available from @bastion/auth-types:
  signInRequestSchema: { email: string().email(), password: string().min(1) }
  signUpRequestSchema: { email: string().email(), password: string().min(12).max(128), displayName: string().min(1).max(255) }

BUILD:

1. src/components/forms/sign-in-form.tsx:
   - Use React Hook Form with @hookform/resolvers/zod + signInRequestSchema.
   - Fields: email (Input type="email"), password (Input type="password" with show/hide toggle).
   - Submit button with loading state.
   - On submit: call useAuth().signIn(email, password).
   - If auth store's mfaPending is set after signIn, navigate to /mfa/challenge.
   - If success (isAuthenticated), navigate to /admin/dashboard.
   - On error: show toast with error message.
   - Links: "Forgot password?" → /password-reset, "Create account" → /sign-up.
   - Style: shadcn form components (FormField, FormItem, FormLabel, FormControl, FormMessage).

2. src/pages/auth/sign-in.tsx:
   - If already authenticated, redirect to /admin/dashboard.
   - Render Card with CardHeader (title: "Sign in to Bastion", description: "Enter your credentials").
   - Render SignInForm inside CardContent.

3. src/components/forms/sign-up-form.tsx:
   - React Hook Form with signUpRequestSchema + additional confirmPassword field (local-only validation).
   - Fields: displayName, email, password, confirmPassword.
   - Validate confirmPassword matches password using .refine().
   - On submit: call useAuth().signUp(email, password, displayName). Navigate to /admin/dashboard.
   - Link: "Already have an account?" → /sign-in.

4. src/pages/auth/sign-up.tsx:
   - Card with title "Create an account", description "Get started with Bastion".
   - Render SignUpForm.

5. src/components/forms/password-reset-request-form.tsx:
   - Single email field. On submit: call requestPasswordReset from auth-api service.
   - ALWAYS show success message regardless of result (prevents email enumeration).
   - After submit: show "Check your email" message with link back to /sign-in.

6. src/pages/auth/password-reset-request.tsx:
   - Card with title "Reset your password", description "Enter your email to receive a reset link".
   - Render PasswordResetRequestForm.

7. src/components/forms/password-reset-confirm-form.tsx:
   - Read token from URL search params (?token=xxx).
   - Fields: newPassword, confirmPassword.
   - On submit: call confirmPasswordReset(token, newPassword) from auth-api service.
   - On success: navigate to /sign-in with toast "Password reset successfully".
   - If no token in URL: show error message.

8. src/pages/auth/password-reset-confirm.tsx:
   - Card with title "Set new password".
   - Render PasswordResetConfirmForm.

9. src/pages/auth/email-verify.tsx:
   - Read token from URL search params.
   - On mount: call verifyEmail(token) from auth-api service.
   - Show loading spinner while processing.
   - On success: show checkmark + "Email verified!" + link to /sign-in.
   - On failure: show error + link to /sign-in.

10. src/pages/not-found.tsx:
    - 404 page with "Page not found" message and link to go home.

11. TESTS (using MSW + @testing-library/react):
    - src/tests/integration/sign-in.test.tsx:
      - Render SignInPage, fill email + password, submit, verify navigation to dashboard.
      - Test validation: empty fields show errors.
      - Test MFA redirect: mock signIn returning mfaRequired, verify navigation to /mfa/challenge.
      - Test error: mock signIn returning 401, verify toast shown.
    - src/tests/integration/sign-up.test.tsx:
      - Render SignUpPage, fill all fields, submit, verify navigation.
      - Test password mismatch shows error.
    - src/tests/unit/components/sign-in-form.test.tsx: test form validation behavior.

After creating everything:
  pnpm --filter @bastion/bastion-ui typecheck
  pnpm --filter @bastion/bastion-ui lint
  pnpm --filter @bastion/bastion-ui build
  pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

## Step 3: MFA Pages

```
Read AGENTS.md. You are the UI Agent building MFA pages for @bastion/bastion-ui.

The auth store has mfaPending state and completeMfa action. MFA API service functions exist.
MFA API endpoints:
  GET  /api/v1/mfa/status            → { totpEnabled, backupCodesEnabled, backupCodesRemaining }
  POST /api/v1/mfa/totp/enroll       → { secret, uri, enrollmentToken }
  POST /api/v1/mfa/totp/verify       → { message }
  DELETE /api/v1/mfa/totp            → { message }
  POST /api/v1/mfa/backup-codes      → { codes: string[] }
  POST /api/v1/mfa/verify            → TokenResponse (for completing sign-in MFA challenge)

Zod schemas from @bastion/auth-types:
  mfaVerifyRequestSchema: { mfaChallengeToken, method: 'totp'|'backup_code', code }
  totpEnrollRequestSchema: { accountName }
  totpVerifyEnrollRequestSchema: { enrollmentToken, code: /^\d{6}$/ }

BUILD:

1. src/components/forms/mfa-totp-form.tsx:
   - 6-digit code input. Use a single text input with maxLength=6 and pattern=[0-9]*.
   - Auto-submit when 6 digits entered (optional, with a submit button as fallback).
   - Props: onSubmit(code: string), isLoading: boolean, error?: string.
   - Large centered text input with letter-spacing for readability.

2. src/components/forms/mfa-backup-code-form.tsx:
   - Single text input for backup code (typically 8 chars).
   - Props: onSubmit(code: string), isLoading: boolean, error?: string.

3. src/pages/auth/mfa-challenge.tsx:
   - Read mfaPending from auth store. If null, redirect to /sign-in.
   - Show available methods as Tabs (TOTP tab, Backup Code tab).
   - TOTP tab: render MfaTotpForm. On submit: call useAuth().completeMfa(token, 'totp', code).
   - Backup tab: render MfaBackupCodeForm. On submit: call useAuth().completeMfa(token, 'backup_code', code).
   - On success (isAuthenticated): navigate to /admin/dashboard.
   - On error: show error message on the form.
   - Card with title "Two-factor authentication", description "Enter your verification code".

4. src/pages/auth/mfa-enroll.tsx (PROTECTED — user must be authenticated):
   - Multi-step wizard:
     Step 1: "Set up authenticator"
       - Call enrollTOTP({ accountName: user.email }) on mount.
       - Display QR code using qrcode.react's QRCodeSVG component with the uri value.
       - Show secret as copyable text ("Can't scan? Enter this code manually: XXXX XXXX ...").
       - "Next" button to go to step 2.
     Step 2: "Verify setup"
       - Render MfaTotpForm.
       - On submit: call verifyTOTPEnrollment(enrollmentToken, code).
       - On success: go to step 3.
     Step 3: "Backup codes"
       - Call generateBackupCodes() and display the codes in a grid.
       - "Copy all codes" button that copies to clipboard.
       - Warning: "Save these codes in a safe place. You won't be able to see them again."
       - "Done" button → navigate to /admin/settings/mfa or /admin/dashboard.
   - Progress indicator showing step 1/2/3.

5. src/pages/admin/settings/mfa-settings.tsx (PROTECTED):
   - Fetch MFA status on mount using TanStack Query + getStatus().
   - If TOTP not enabled:
     - Card with "Two-factor authentication is not enabled" + "Enable TOTP" button → navigate to /mfa/enroll.
   - If TOTP enabled:
     - Card showing "TOTP is enabled" with green badge.
     - "Disable TOTP" button with ConfirmDialog ("Are you sure? This will make your account less secure.").
     - On confirm: call disableTOTP(), refetch status.
   - Backup codes section:
     - Show "X backup codes remaining" if backupCodesEnabled.
     - "Regenerate backup codes" button with warning that old codes are invalidated.
     - On confirm: call generateBackupCodes(), show new codes.

6. TESTS:
   - src/tests/integration/mfa-challenge.test.tsx:
     - Set up auth store with mfaPending. Render MfaChallengePage.
     - Fill TOTP code, submit, verify completeMfa called, verify navigation.
     - Test backup code tab.
   - src/tests/unit/components/mfa-totp-form.test.tsx: validation, submit callback.
   - src/tests/unit/pages/mfa-enroll.test.tsx: multi-step flow with MSW mocks.

After creating everything:
  pnpm --filter @bastion/bastion-ui typecheck
  pnpm --filter @bastion/bastion-ui lint
  pnpm --filter @bastion/bastion-ui build
  pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

## Step 4: Admin Dashboard + Users Management

```
Read AGENTS.md. You are the UI Agent building the admin dashboard and user management pages
for @bastion/bastion-ui.

The layout, routing, API services, shared components (DataTable, PageHeader, ConfirmDialog, etc.)
are already built. Use TanStack Query for all data fetching. Use the typed API service functions.

Admin API endpoints for users:
  POST   /api/v1/admin/users          → { data: User }
  GET    /api/v1/admin/users?page=&limit= → { data: User[], pagination: { page, limit, total, totalPages } }
  GET    /api/v1/admin/users/:id      → { data: User }
  PATCH  /api/v1/admin/users/:id      → { data: User }
  DELETE /api/v1/admin/users/:id      → { success }
  GET    /api/v1/admin/users/:id/roles → { data: Role[] }
  POST   /api/v1/admin/roles/assign   body: { userId, roleId } → { success }
  POST   /api/v1/admin/roles/remove   body: { userId, roleId } → { success }
  GET    /api/v1/admin/roles          → { data: Role[] }

Zod schemas: adminCreateUserRequestSchema, adminUpdateUserRequestSchema, adminAssignRoleRequestSchema.

BUILD:

1. src/pages/admin/dashboard.tsx:
   - Page title "Dashboard" with description "Overview of your Bastion instance".
   - 4 stat cards in a responsive grid (2 cols on mobile, 4 on desktop):
     - Total Users: fetch GET /api/v1/admin/users?page=1&limit=1, read pagination.total
     - Total Clients: fetch GET /api/v1/admin/clients, count data array length
     - Total Roles: fetch GET /api/v1/admin/roles, count data array length
     - Active Sessions: fetch GET /api/v1/sessions, count sessions array length
   - Each card shows: icon (lucide), label, count, skeleton while loading.
   - Use TanStack Query with staleTime: 30000 for caching.

2. src/components/forms/user-form.tsx:
   - Mode prop: 'create' | 'edit'.
   - For create: React Hook Form + adminCreateUserRequestSchema.
     Fields: email, displayName, password, status (Select: active/inactive/suspended), emailVerified (Checkbox).
   - For edit: React Hook Form + adminUpdateUserRequestSchema.
     Fields: email, displayName, status (+ 'deleted' option), emailVerified, avatarUrl.
     Pre-fill with existing user data.
   - Submit button with loading state.

3. src/pages/admin/users/users-list.tsx:
   - PageHeader: "Users" + "Create User" button → /admin/users/new.
   - DataTable with columns:
     - Display Name (with Avatar)
     - Email
     - Status (Badge: green=active, yellow=inactive, red=suspended)
     - Email Verified (check/x icon)
     - Created (formatted date)
     - Actions (dropdown: View, Delete)
   - Pagination from API response.
   - Use TanStack Query: useQuery(['users', page], () => listUsers(page, 20)).
   - Delete action shows ConfirmDialog, calls deleteUser, invalidates query.

4. src/pages/admin/users/user-create.tsx:
   - PageHeader: "Create User" with back button to /admin/users.
   - Card with UserForm mode="create".
   - On submit: call createUser, show success toast, navigate to /admin/users/:id.

5. src/pages/admin/users/user-detail.tsx:
   - Fetch user by ID: useQuery(['user', id], () => getUser(id)).
   - PageHeader: user display name + back button.
   - Tabs: "Details" and "Roles".
   - Details tab: UserForm mode="edit" with pre-filled data.
     On submit: call updateUser, invalidate query, show success toast.
   - Roles tab:
     - List current roles in a simple table (Name, Description, remove button).
     - "Assign Role" button opens a Dialog with a Select of available roles
       (fetch all roles, filter out already-assigned ones).
     - On assign: call assignRole, invalidate queries.
     - On remove: ConfirmDialog, call removeRole, invalidate queries.
   - Delete User button at bottom with ConfirmDialog → navigate to /admin/users.

6. TESTS:
   - src/tests/unit/pages/users-list.test.tsx:
     - MSW mock: return paginated users. Verify table renders rows. Test pagination.
   - src/tests/unit/pages/user-create.test.tsx:
     - Fill form, submit, verify API called with correct body.
   - src/tests/unit/pages/user-detail.test.tsx:
     - Mock user data, verify edit form pre-filled, test role assignment.

After creating everything:
  pnpm --filter @bastion/bastion-ui typecheck
  pnpm --filter @bastion/bastion-ui lint
  pnpm --filter @bastion/bastion-ui build
  pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

## Step 5: Tenants, Clients, Roles Management

```
Read AGENTS.md. You are the UI Agent building tenant, client, and role management pages
for @bastion/bastion-ui.

Use existing shared components (DataTable, PageHeader, ConfirmDialog), TanStack Query for data fetching,
and typed API service functions. Follow the exact same patterns as the user management pages.

Admin API endpoints:
  Tenants: POST /admin/tenants, GET /admin/tenants/:id, DELETE /admin/tenants/:id
  Clients: POST /admin/clients, GET /admin/clients, GET /admin/clients/:id, DELETE /admin/clients/:id
  Roles:   POST /admin/roles, GET /admin/roles, GET /admin/roles/:id, DELETE /admin/roles/:id
  Permissions: POST /admin/permissions body: { name, description, resource, action }

Zod schemas: adminCreateTenantRequestSchema, adminCreateClientRequestSchema

NOTE: There is no GET /admin/tenants list endpoint in auth-server currently.
For the tenants list page, show a message that listing is not yet available, and offer
a "Create Tenant" button and a "Look up tenant by ID" search field that fetches GET /admin/tenants/:id.

BUILD:

1. TENANTS:
   a. src/components/forms/tenant-form.tsx:
      - React Hook Form + adminCreateTenantRequestSchema.
      - Fields: name (Input), slug (Input with auto-generate from name: lowercase, replace spaces with hyphens),
        plan (Select: free/starter/pro/enterprise).
   b. src/pages/admin/tenants/tenants-list.tsx:
      - PageHeader: "Tenants" + "Create Tenant" button.
      - Info banner: "Tenant listing requires the list endpoint. Use tenant ID to look up individual tenants."
      - Search by ID: Input + "Look Up" button. On submit: fetch getTenant(id), display result in a card.
      - Show found tenant details: name, slug, plan, status, createdAt.
   c. src/pages/admin/tenants/tenant-create.tsx:
      - Card with TenantForm. On submit: call createTenant, navigate to /admin/tenants/:id.
   d. src/pages/admin/tenants/tenant-detail.tsx:
      - Fetch tenant by route param ID.
      - Show: name, slug, plan (badge), status (badge), createdAt, updatedAt.
      - Read-only display (no edit endpoint).
      - Delete button with ConfirmDialog → navigate to /admin/tenants.

2. CLIENTS:
   a. src/components/forms/client-form.tsx:
      - React Hook Form + adminCreateClientRequestSchema.
      - Fields:
        - name (Input)
        - type (Select: web/spa/mobile/service)
        - redirectUris (dynamic list: Input + "Add" button, each item has "Remove" button)
        - allowedScopes (dynamic list, same pattern, common suggestions: openid, profile, email, offline_access)
        - Advanced settings (collapsible section):
          - refreshTokenEnabled (Switch, default true)
          - accessTokenTTL (Input type=number, default 900)
          - refreshTokenTTL (Input type=number, default 604800)
          - dpopRequired (Switch, default false)
          - mfaRequired (Switch, default false)
   b. src/pages/admin/clients/clients-list.tsx:
      - PageHeader: "Client Applications" + "Create Client" button.
      - DataTable: Name, Type (badge), Redirect URIs (count), Created, Actions (View, Delete).
      - Fetch with useQuery(['clients'], () => listClients()).
   c. src/pages/admin/clients/client-create.tsx:
      - Card with ClientForm. On success: show created client details including clientSecret
        (shown ONCE, with copy button and warning "Save this secret — it won't be shown again").
   d. src/pages/admin/clients/client-detail.tsx:
      - Fetch client by ID. Display all fields in a read-only detail view.
      - Show redirect URIs as a list, scopes as badges.
      - Show settings in a details section.
      - Delete button with ConfirmDialog.

3. ROLES:
   a. src/components/forms/role-form.tsx:
      - Fields: name (Input), description (Input/Textarea).
   b. src/pages/admin/roles/roles-list.tsx:
      - PageHeader: "Roles" + "Create Role" button.
      - DataTable: Name, Description, Actions (View, Delete).
      - Fetch with useQuery(['roles'], () => listRoles()).
   c. src/pages/admin/roles/role-create.tsx:
      - Card with RoleForm. On submit: call createRole, navigate to /admin/roles/:id.
   d. src/pages/admin/roles/role-detail.tsx:
      - Fetch role by ID.
      - Display role name and description.
      - Permissions section:
        - Show current role permissions (if available from API — note: there may not be a list-permissions-by-role endpoint;
          in that case show a "Permissions management coming soon" placeholder).
        - "Add Permission" button opens Dialog with form: name, description, resource (Input), action (Select: read/write/delete/manage).
        - On submit: call createPermission, show success toast.
      - Delete role button with ConfirmDialog.

4. TESTS:
   - At least one test per page verifying it renders with MSW mocked data.
   - Test client form dynamic list (add/remove redirectUri).
   - Test tenant lookup by ID.

After creating everything:
  pnpm --filter @bastion/bastion-ui typecheck
  pnpm --filter @bastion/bastion-ui lint
  pnpm --filter @bastion/bastion-ui build
  pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

## Step 6: Sessions + Final Polish

```
Read AGENTS.md. You are the UI Agent completing the final pages and polishing @bastion/bastion-ui.

Session API endpoints:
  GET    /api/v1/sessions             → { sessions: Session[] }
  GET    /api/v1/sessions/:sessionId  → { session: Session }
  DELETE /api/v1/sessions/:sessionId  → { success }
  DELETE /api/v1/sessions             → { destroyed: number }

Session shape: { id, userId, ipAddress, userAgent, expiresAt, createdAt, lastActiveAt }

BUILD:

1. src/pages/admin/sessions/sessions-list.tsx:
   - PageHeader: "Sessions" + "Revoke All Sessions" button (destructive, with ConfirmDialog).
   - DataTable columns:
     - Session ID (first 8 chars with tooltip showing full ID)
     - IP Address
     - User Agent (parse to browser name if possible, or show truncated raw string)
     - Created (relative time: "2 hours ago")
     - Last Active (relative time)
     - Expires (formatted date)
     - Actions: "Revoke" button with ConfirmDialog
   - Fetch with useQuery(['sessions'], () => listSessions()).
   - Revoke: call revokeSession(id), invalidate query, show toast.
   - Revoke All: call revokeAllSessions(), invalidate query, show toast "Revoked X sessions".
     NOTE: This will log the user out! Show warning in ConfirmDialog.

2. src/lib/format.ts:
   - formatDate(date: string | Date): string — "Jan 15, 2025"
   - formatDateTime(date: string | Date): string — "Jan 15, 2025, 2:30 PM"
   - formatRelativeTime(date: string | Date): string — "2 hours ago", "3 days ago", etc.
     Use native Intl.RelativeTimeFormat, no external libraries.
   - truncate(str: string, maxLength: number): string

3. RESPONSIVE DESIGN PASS:
   - Ensure all pages work on mobile (min-width 320px).
   - Sidebar collapses to a Sheet (slide-out) on mobile.
   - DataTable: on mobile, hide less important columns or use a horizontal scroll.
   - Forms: full-width on mobile, max-width on desktop.
   - Cards: stack vertically on mobile, grid on desktop.

4. LOADING & ERROR STATES:
   - All pages using TanStack Query should show:
     - Skeleton/spinner while loading (isLoading).
     - Error message with retry button on error (isError).
   - ErrorBoundary at the router level to catch unexpected errors.

5. src/pages/not-found.tsx:
   - Verify 404 page exists and is properly routed for unknown paths.
   - Show a friendly message with link to /admin/dashboard.

6. FINAL VERIFICATION:
   - Navigate every route and ensure no TypeScript errors, no runtime crashes.
   - Verify dark mode works on all pages.
   - Verify theme preference persists in localStorage.
   - Verify toast notifications appear on success/error actions.

7. Update README.md with:
   - Available pages and routes.
   - How to configure environment variables.
   - How to connect to auth-server in development.

8. TESTS:
   - src/tests/unit/pages/sessions-list.test.tsx: render with MSW mock, test revoke action.
   - src/tests/unit/lib/format.test.ts: test all format functions.
   - Run full test suite.

After creating everything:
  pnpm --filter @bastion/bastion-ui typecheck
  pnpm --filter @bastion/bastion-ui lint
  pnpm --filter @bastion/bastion-ui build
  pnpm --filter @bastion/bastion-ui test
  pnpm --filter @bastion/bastion-ui test:coverage

Fix ALL issues until every command passes. Coverage must be >= 90% statements.
```

---

## Step 7: Fix Zod Version Mismatch + Use Shared Schemas

```
Read AGENTS.md. You are the Fixup Agent resolving a Zod version mismatch in @bastion/bastion-ui.

PROBLEM:
@bastion/auth-types uses Zod 4 (^4.3.6) but @bastion/bastion-ui was set up with Zod 3 (^3.23.0).
Because of this mismatch, previous steps created LOCAL Zod schemas that duplicate the ones in
@bastion/auth-types instead of importing them. This violates the principle of having a single
source of truth for validation schemas.

THE FIX:

1. UPGRADE ZOD in apps/bastion-ui/package.json:
   - Change "zod" from "^3.23.0" to "^4.3.6" (same as @bastion/auth-types)
   - Change "@hookform/resolvers" from "^3.9.0" to "^5.2.0" (v5 supports Zod 4 auto-detection)
   - Run: pnpm install

2. UPDATE ALL FORM COMPONENTS to import schemas from @bastion/auth-types instead of local definitions.
   Search for ALL files that define local Zod schemas (z.object, z.string, etc.) that duplicate
   schemas from @bastion/auth-types. Replace them with imports.

   Schemas available from @bastion/auth-types:
     signInRequestSchema       → { email, password }
     signUpRequestSchema       → { email, password, displayName }
     refreshTokenRequestSchema → { refreshToken }
     revokeTokenRequestSchema  → { token, tokenTypeHint? }
     logoutRequestSchema       → { refreshToken? }
     adminCreateUserRequestSchema   → { email, password, displayName, status, emailVerified, metadata }
     adminUpdateUserRequestSchema   → { email?, displayName?, status?, emailVerified?, avatarUrl?, metadata? }
     adminCreateTenantRequestSchema → { name, slug, plan, settings? }
     adminCreateClientRequestSchema → { name, type, redirectUris, allowedScopes, settings? }
     adminAssignRoleRequestSchema   → { userId, roleId }
     totpEnrollRequestSchema        → { accountName }
     totpVerifyEnrollRequestSchema  → { enrollmentToken, code }
     mfaVerifyRequestSchema         → { mfaChallengeToken, method, code }

   For forms that need extra fields (like confirmPassword), extend the imported schema:
     const signUpFormSchema = signUpRequestSchema.extend({
       confirmPassword: z.string().min(1, 'Please confirm your password'),
     }).refine(data => data.password === data.confirmPassword, { ... });

   NOTE on Zod 4 API changes: Zod 4 may have slightly different APIs than Zod 3.
   Key differences to watch for:
   - z.infer<typeof schema> still works
   - .parse() and .safeParse() still work
   - .refine() and .superRefine() still work
   - .extend() still works on object schemas
   - For @hookform/resolvers: import { zodResolver } from '@hookform/resolvers/zod' still works,
     it auto-detects Zod 4 at runtime

3. DELETE all local schema definitions that are now redundant.
   Search for patterns like:
   - "const signInSchema = z.object"
   - "const loginSchema = z.object"
   - "const signUpSchema = z.object"
   - Any z.object({...}) in form files that duplicates an @bastion/auth-types schema

4. UPDATE the shadcn form.tsx component if needed.
   The Form component from shadcn uses react-hook-form. Ensure it works with the new
   @hookform/resolvers v5. The API should be identical:
     const form = useForm({ resolver: zodResolver(schema) })

5. VERIFY all imports resolve correctly.
   Since @bastion/auth-types is "type":"module" with NodeNext resolution, and the UI uses
   Bundler resolution, Vite should resolve workspace:* imports through the pnpm symlink.
   If imports fail, check that @bastion/auth-types has proper "exports" in package.json
   or that the main/types fields are correct. You may need to import from the specific
   subpath: import { signInRequestSchema } from '@bastion/auth-types';

6. RUN FULL VALIDATION:
   pnpm install
   pnpm --filter @bastion/bastion-ui typecheck
   pnpm --filter @bastion/bastion-ui lint
   pnpm --filter @bastion/bastion-ui build
   pnpm --filter @bastion/bastion-ui test

   Fix ALL issues until every command passes. If Zod 4 introduces type incompatibilities
   with react-hook-form, check the @hookform/resolvers docs for Zod 4 migration notes.

7. VERIFY the imported schemas work correctly at runtime by ensuring existing tests still pass.
   If any test used the local schema, update it to use the imported one.

After ALL validations pass, write a brief summary of:
- How many files were changed
- How many local schemas were removed
- Any Zod 4 API differences encountered
```

---

## Handoff Note

After all steps are complete, the Bastion UI should:
- Build cleanly with `pnpm --filter @bastion/bastion-ui build`
- Pass all tests with 90%+ coverage
- Be runnable with `pnpm --filter @bastion/bastion-ui dev` (opens on http://localhost:5173)
- Proxy all API calls to auth-server on port 3000 via Vite dev proxy
- Support dark/light mode with persistent preference
- Have complete admin CRUD for users, tenants (partial), clients, roles
- Have full login/signup/MFA flows
- Have session management with revoke capability

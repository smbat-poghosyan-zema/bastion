# PromptBook-MultiTenant.md — Bastion Multi-Tenant Admin Panel Upgrade

> **Purpose:** Upgrade `apps/bastion-ui/` from a single-tenant admin tool to a universal multi-tenant
> admin panel. Adds backend "me" endpoints, runtime tenant context switching, permission-aware UI,
> onboarding wizard, and cross-app integration testing with the sample-app.
>
> Executed by `scripts/run-promptbook-multitenant.sh`.
>
> **Section 1 (Steps 1-8):** Build prompts — backend endpoints, UI stores, components, pages.
> **Section 2 (Steps 9-13):** Test prompts — browser-based QA via Chrome extension.

---

## Section 1: Build Steps

---

### Step 1: Backend — "Me" Endpoints + Tenant Update

**Goal:** Add `GET /api/v1/admin/users/me`, `GET /api/v1/admin/users/me/tenants`, and `PATCH /api/v1/admin/tenants/:id` to the auth-server so the UI can discover the current user's profile, accessible tenants, and update tenant settings.

**Why:** The bastion-ui hardcodes `VITE_TENANT_ID` via `apps/bastion-ui/src/config/env.ts` line 6 and sends it as `x-tenant-id` from `apps/bastion-ui/src/lib/api-client.ts` line 104. To become multi-tenant, the UI needs runtime discovery of the current user's tenants. The auth-server has no endpoint for this. `PATCH /admin/tenants/:id` is also missing — `apps/auth-server/src/routes/admin.ts` has POST, GET, GET/:id, DELETE but no PATCH.

```
Read AGENTS.md fully. You are the API Agent adding "me" endpoints and tenant update to @bastion/auth-server.

CONTEXT:
The bastion-ui hardcodes tenant ID via VITE_TENANT_ID (apps/bastion-ui/src/config/env.ts line 6).
To support multi-tenant switching, the UI needs runtime discovery of the current user's tenants.
Multi-tenant membership is tracked in OpenFGA (no DB junction table). Each user has one primary
tenantId in the DB, but may have OpenFGA tuples granting member/admin on multiple tenants.

The auth-server already has:
- JWT with claims: sub, email, display_name, tenant_id, scopes (see apps/auth-server/src/services/auth-service.ts)
- OpenFGA authzClient with listObjects() method (packages/auth-authz/src/client/openfga-client.ts)
- Admin routes at /api/v1/admin/* (apps/auth-server/src/routes/admin.ts)
- AdminService with full CRUD (apps/auth-server/src/services/admin-service.ts)
- Tenant queries including updateTenant in @bastion/auth-db (packages/auth-db/src/queries/tenant-queries.ts)

REFERENCE FILES (read these first):
- apps/auth-server/src/routes/admin.ts — existing admin route patterns, extractContext helper
- apps/auth-server/src/services/admin-service.ts — existing service patterns, sanitizeUser, sanitizeTenant
- packages/auth-authz/src/client/openfga-client.ts — listObjects() method
- packages/auth-db/src/queries/tenant-queries.ts — updateTenant() query
- packages/auth-types/src/api/admin-requests.ts — existing admin request schemas
- packages/auth-types/src/models/tenant.ts — tenant model and updateTenantSchema

BUILD:

1. ADD adminUpdateTenantRequestSchema to @bastion/auth-types:
   File: packages/auth-types/src/api/admin-requests.ts
   - Add: adminUpdateTenantRequestSchema = z.object({
       name: z.string().min(1).max(255).optional(),
       plan: z.enum(['free', 'starter', 'pro', 'enterprise']).optional(),
       settings: z.object({ features: z.record(z.string(), z.boolean()).default({}) }).optional(),
     })
   - Export type: AdminUpdateTenantRequest = z.infer<typeof adminUpdateTenantRequestSchema>
   - Add to the barrel export in packages/auth-types/src/index.ts

2. ADD updateTenant to AdminService:
   File: apps/auth-server/src/services/admin-service.ts
   - Add updateTenant method to the AdminService interface:
     readonly updateTenant: (
       tenantId: string,
       request: AdminUpdateTenantRequest,
       actorId: string,
     ) => Promise<Record<string, unknown>>;
   - Implement updateTenantOp:
     a. findTenantById(db, tenantId) — throw NotFoundError if missing
     b. Strip undefined values (same pattern as updateUserOp)
     c. Call updateTenant(db, tenantId, updateData) from @bastion/auth-db
     d. insertAuditLog with action 'admin.tenant.updated'
     e. Return sanitizeTenant(updated)
   - Wire into the return object alongside existing methods

3. ADD getCurrentUser to AdminService:
   File: apps/auth-server/src/services/admin-service.ts
   - Add method to interface:
     readonly getCurrentUser: (userId: string) => Promise<Record<string, unknown>>;
   - Implement: findUserById(db, userId), throw NotFoundError if missing, sanitizeUser()

4. ADD getUserTenants to AdminService:
   File: apps/auth-server/src/services/admin-service.ts
   - Add method to interface:
     readonly getUserTenants: (userId: string) => Promise<readonly Record<string, unknown>[]>;
   - Implement getUserTenantsOp:
     a. Call authzClient.listObjects({ user: `user:${userId}`, relation: 'member', type: 'tenant' })
     b. This returns strings like "tenant:uuid-here" — extract the UUID after the colon
     c. For each tenant ID, call findTenantById(db, tenantId)
     d. Filter out undefined results (tenant may have been deleted from DB)
     e. Return array of sanitizeTenant() results
     f. If authzClient is not available or throws, fall back to:
        just look up the user's primary tenant from their DB record and return that

5. ADD routes in apps/auth-server/src/routes/admin.ts:

   a. GET /api/v1/admin/users/me (after the preHandler requireAuth hook):
      - Extract user.sub from request.user (no tenant context required)
      - Call adminService.getCurrentUser(user.sub)
      - Return { data: result }
      - Permission check: NONE (any authenticated user can read their own profile)

   b. GET /api/v1/admin/users/me/tenants:
      - Extract user.sub from request.user
      - Call adminService.getUserTenants(user.sub)
      - Return { data: tenants }
      - Permission check: NONE (any authenticated user can list their own tenants)
      - IMPORTANT: These two "me" routes MUST be registered BEFORE the /users/:id
        route, otherwise "/me" will be captured as a :id parameter

   c. PATCH /api/v1/admin/tenants/:id:
      - Extract user context (user.sub required, tenant context not required)
      - checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform')
      - Parse body with adminUpdateTenantRequestSchema
      - Call adminService.updateTenant(id, body, user.sub)
      - Return { data: result }

6. ADD tests:
   File: apps/auth-server/tests/unit/routes/admin-me.test.ts
   - Test GET /admin/users/me returns current user profile
   - Test GET /admin/users/me returns 401 without auth
   - Test GET /admin/users/me/tenants returns tenant list
   - Test GET /admin/users/me/tenants returns empty array when no FGA tuples exist

   File: apps/auth-server/tests/unit/routes/admin-tenants-update.test.ts
   - Test PATCH /admin/tenants/:id updates tenant name
   - Test PATCH /admin/tenants/:id updates tenant plan
   - Test PATCH /admin/tenants/:id requires can_manage_tenants permission
   - Test PATCH /admin/tenants/:id returns 404 for nonexistent tenant

   File: apps/auth-server/tests/unit/services/admin-service-me.test.ts
   - Test getCurrentUser returns sanitized user
   - Test getCurrentUser throws NotFoundError for missing user
   - Test getUserTenants calls listObjects and resolves tenant details
   - Test getUserTenants returns primary tenant when authzClient unavailable

CONSTRAINTS:
- The "me" routes must NOT require x-tenant-id header (they are user-scoped, not tenant-scoped)
- The "me" routes MUST be registered BEFORE /users/:id to avoid path collision
- PATCH tenants requires system:platform permission (same as POST/DELETE tenants)
- Follow existing patterns in admin.ts exactly (extractContext, checkPermission, etc.)
- Import adminUpdateTenantRequestSchema from @bastion/auth-types
- No raw SQL — use existing Drizzle query builders
- Secrets never in logs or error messages

VALIDATION:
pnpm --filter @bastion/auth-types test && pnpm --filter @bastion/auth-types typecheck
pnpm --filter @bastion/auth-server test && pnpm --filter @bastion/auth-server typecheck && pnpm lint

DONE WHEN:
- GET /api/v1/admin/users/me returns the authenticated user's profile
- GET /api/v1/admin/users/me/tenants returns the list of tenants the user has access to
- PATCH /api/v1/admin/tenants/:id updates tenant fields
- All existing tests still pass
- All new endpoints have tests covering happy path and error cases
```

---

### Step 2: Tenant Context Store + Dynamic API Client

**Goal:** Create a Zustand tenant store, modify the API client to read tenant ID dynamically from the store instead of `env.tenantId`, and wire initialization into the auth flow.

**Why:** Currently `apps/bastion-ui/src/lib/api-client.ts` line 104 reads `env.tenantId` which is a compile-time constant from `VITE_TENANT_ID`. The API client's `buildHeaders` function injects this static value. We need the tenant ID to come from a runtime store that users can switch.

```
Read AGENTS.md fully. You are the Core Agent building the tenant context system for @bastion/bastion-ui.

PROBLEM: The API client (apps/bastion-ui/src/lib/api-client.ts line 104) uses env.tenantId
which is a compile-time constant from VITE_TENANT_ID. To support multi-tenant switching,
the tenant ID must come from a runtime Zustand store.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/lib/api-client.ts — current API client with env.tenantId at line 104
- apps/bastion-ui/src/stores/auth-store.ts — Zustand store pattern with registerAuthCallbacks
- apps/bastion-ui/src/config/env.ts — current VITE_TENANT_ID config
- apps/bastion-ui/src/services/tenants-api.ts — existing tenant API service
- apps/bastion-ui/src/components/layout/protected-route.tsx — auth guard pattern
- apps/bastion-ui/src/hooks/use-auth.ts — hook wrapper pattern
- apps/bastion-ui/src/app.tsx — router configuration

BUILD:

1. CREATE apps/bastion-ui/src/stores/tenant-store.ts:
   - Zustand store following the EXACT same pattern as auth-store.ts
   - Interface TenantInfo:
     { id: string; name: string; slug: string; plan: string; }
   - Interface TenantState:
     currentTenantId: string | null;
     currentTenant: TenantInfo | null;
     availableTenants: TenantInfo[];
     isLoading: boolean;
     isPlatformAdmin: boolean;
     setCurrentTenant: (tenantId: string) => void;
     fetchAvailableTenants: () => Promise<void>;
     checkPlatformAdmin: () => Promise<void>;
     clear: () => void;
   - fetchAvailableTenants:
     a. Call GET /api/v1/admin/users/me/tenants (use apiClient.get directly — NOT via a
        service that would create a circular dependency with the tenant header)
     b. Store result in availableTenants
     c. If currentTenantId is null and tenants exist, set the first tenant as current
     d. If currentTenantId is set, verify it still exists in the list
     e. On error: set availableTenants to empty, log warning
   - setCurrentTenant:
     a. Set currentTenantId and currentTenant from availableTenants
     b. Persist the selection to localStorage key 'bastion-current-tenant'
   - checkPlatformAdmin:
     a. Try calling GET /api/v1/admin/tenants?page=1&limit=1
     b. If it succeeds (not 403), set isPlatformAdmin = true
     c. If it fails with 403, set isPlatformAdmin = false
     d. This is a pragmatic check — the tenant list endpoint requires system:platform permission
   - On store creation, read currentTenantId from localStorage 'bastion-current-tenant'
   - Register a callback for the API client (same pattern as registerAuthCallbacks):
     Export registerTenantCallback that sets getTenantId for the api-client
   - Export: useTenantStore

2. MODIFY apps/bastion-ui/src/lib/api-client.ts:
   - Add a new callback registration for tenant ID (alongside existing auth callbacks):
     let getTenantId: () => string | null = () => null;
     export function registerTenantCallback(callback: typeof getTenantId): void {
       getTenantId = callback;
     }
   - In buildHeaders() at line 97-116, REPLACE:
     if (env.tenantId) { headers['x-tenant-id'] = env.tenantId; }
     WITH:
     const tenantId = getTenantId() || env.tenantId || null;
     if (tenantId) { headers['x-tenant-id'] = tenantId; }
   - In attemptRefresh() at line 63-95, REPLACE the env.tenantId usage:
     const tenantId = getTenantId() || env.tenantId || null;
     ...(tenantId ? { 'x-tenant-id': tenantId } : {})
   - This keeps env.tenantId as fallback during migration

3. MODIFY apps/bastion-ui/src/stores/auth-store.ts:
   - Import useTenantStore from '@/stores/tenant-store'
   - In signIn() and signUp(), after storeTokens and fetchUser, add:
     try {
       await useTenantStore.getState().fetchAvailableTenants();
       await useTenantStore.getState().checkPlatformAdmin();
     } catch {
       // Non-fatal: tenant discovery failure should not block sign-in
     }
   - In initialize(), after refresh session succeeds, add the same tenant fetch
   - In clearAuth(), also call useTenantStore.getState().clear()

4. MODIFY apps/bastion-ui/src/components/layout/protected-route.tsx:
   - Import useTenantStore
   - After the auth check, also check if tenant context is loaded:
     const { isLoading: tenantLoading, availableTenants } = useTenantStore();
     If isAuthenticated but tenantLoading, show loading spinner
     If isAuthenticated and !tenantLoading and availableTenants.length === 0,
     show an error state: "No tenants available. Contact your administrator."

5. CREATE apps/bastion-ui/src/hooks/use-tenant.ts:
   - export function useTenant() { return useTenantStore(); }

6. ADD MSW mock handlers for the new endpoints:
   File: apps/bastion-ui/src/tests/mocks/handlers.ts
   - Add handler for GET /api/v1/admin/users/me:
     Return { data: { id: 'user-123', email: 'test@example.com', displayName: 'Test User',
       tenantId: 'tenant-456', status: 'active', emailVerified: true,
       createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } }
   - Add handler for GET /api/v1/admin/users/me/tenants:
     Return { data: [
       { id: 'tenant-456', name: 'Dev Tenant', slug: 'dev', plan: 'pro' },
       { id: 'tenant-789', name: 'Staging Tenant', slug: 'staging', plan: 'starter' },
     ] }
   - Add handler for GET /api/v1/admin/tenants with query params (for platform admin check):
     Return { data: [...], pagination: { page: 1, limit: 1, total: 2, totalPages: 2 } }

7. ADD tests:
   File: apps/bastion-ui/src/tests/unit/stores/tenant-store.test.ts:
   - Test fetchAvailableTenants populates the store
   - Test setCurrentTenant switches tenant and persists to localStorage
   - Test setCurrentTenant validates tenant exists in available list
   - Test clear resets all tenant state
   - Test checkPlatformAdmin sets isPlatformAdmin on success
   - Test checkPlatformAdmin sets false on 403

   File: apps/bastion-ui/src/tests/unit/lib/api-client.test.ts (update existing):
   - Add test: tenant ID from registerTenantCallback is sent as x-tenant-id header
   - Add test: fallback to env.tenantId when callback returns null

CONSTRAINTS:
- Avoid circular imports: tenant-store imports apiClient, apiClient uses getTenantId callback
  (callback registration breaks the cycle — same pattern as auth)
- Do NOT remove VITE_TENANT_ID support — it serves as fallback
- The tenant store must work even when /me/tenants returns empty
- localStorage key: 'bastion-current-tenant' (just the tenant ID string)
- All existing tests must still pass

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

### Step 3: Tenant Switcher UI + Admin Layout Update

**Goal:** Build the TenantSwitcher component, integrate it into the admin layout topbar, add platform admin indicators, and update the sidebar for permission-based navigation.

**Why:** After Step 2, the tenant store exists but the user has no way to see or switch tenants in the UI. The topbar only shows breadcrumbs and user menu. The sidebar shows the same nav items regardless of role.

```
Read AGENTS.md fully. You are the UI Agent building the tenant switcher and layout updates for @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/components/layout/topbar.tsx — current topbar (will be modified)
- apps/bastion-ui/src/components/layout/sidebar.tsx — current sidebar (will be modified)
- apps/bastion-ui/src/components/layout/admin-layout.tsx — current layout wrapper
- apps/bastion-ui/src/stores/tenant-store.ts — tenant store (created in Step 2)
- apps/bastion-ui/src/hooks/use-tenant.ts — tenant hook (created in Step 2)
- apps/bastion-ui/src/hooks/use-auth.ts — auth hook
- apps/bastion-ui/src/components/ui/popover.tsx — Popover component
- apps/bastion-ui/src/components/ui/badge.tsx — Badge component
- apps/bastion-ui/src/lib/query-client.ts — query client for cache invalidation

BUILD:

1. CREATE apps/bastion-ui/src/components/shared/tenant-switcher.tsx:
   - Import useTenant from '@/hooks/use-tenant'
   - Import queryClient from '@/lib/query-client'
   - Render a Popover (not Select — we need custom content):
     a. Trigger: Button showing current tenant name + plan badge + ChevronDown icon
        - If no tenant selected, show "Select Tenant"
        - Button styling: ghost variant, flex items-center gap-2
     b. Popover content:
        - Header: "Switch Tenant"
        - List of available tenants, each showing:
          * Tenant name (font-medium)
          * Tenant slug (text-muted-foreground, text-xs)
          * Plan badge
          * Check icon if it's the current tenant
        - Each tenant is clickable
     c. On tenant click:
        - Call useTenant().setCurrentTenant(tenant.id)
        - Call queryClient.invalidateQueries() to refetch ALL data with new tenant context
        - Close the popover
        - Show toast: "Switched to {tenant.name}"
   - If only one tenant available, render the tenant name as a static label (no dropdown)
   - If zero tenants, render nothing

2. CREATE apps/bastion-ui/src/components/shared/platform-admin-badge.tsx:
   - Import useTenant from '@/hooks/use-tenant'
   - If isPlatformAdmin is true, render:
     <Badge variant="outline" className="border-amber-500 text-amber-600">
       <Crown className="mr-1 size-3" /> Platform Admin
     </Badge>
   - If false, render nothing
   - Import Crown from lucide-react

3. MODIFY apps/bastion-ui/src/components/layout/topbar.tsx:
   - Import TenantSwitcher and PlatformAdminBadge
   - Add between breadcrumbs and right-side controls:
     <TenantSwitcher />
     <PlatformAdminBadge />
   - On mobile, collapse TenantSwitcher to just an icon/initial

4. MODIFY apps/bastion-ui/src/components/layout/sidebar.tsx:
   - Import useTenant from '@/hooks/use-tenant'
   - Split NAV_ITEMS into two groups:
     TENANT_NAV_ITEMS = [
       { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
       { to: '/admin/users', label: 'Users', icon: Users },
       { to: '/admin/clients', label: 'Clients', icon: AppWindow },
       { to: '/admin/roles', label: 'Roles', icon: Shield },
       { to: '/admin/sessions', label: 'Sessions', icon: MonitorSmartphone },
       { to: '/admin/settings/mfa', label: 'Settings', icon: Settings },
     ];
     PLATFORM_NAV_ITEMS = [
       { to: '/admin/tenants', label: 'Tenants', icon: Building2 },
     ];
   - Show TENANT_NAV_ITEMS always. If isPlatformAdmin, show separator + "Platform" label + PLATFORM_NAV_ITEMS
   - Non-platform-admins will NOT see the Tenants nav item

5. ADD tests:
   File: apps/bastion-ui/src/tests/unit/components/tenant-switcher.test.tsx:
   - Test renders current tenant name
   - Test renders tenant list in popover when clicked
   - Test clicking different tenant calls setCurrentTenant and invalidates queries
   - Test renders static label when only one tenant
   - Test renders nothing when no tenants

   File: apps/bastion-ui/src/tests/unit/components/platform-admin-badge.test.tsx:
   - Test renders badge when isPlatformAdmin is true
   - Test renders nothing when isPlatformAdmin is false

   File: apps/bastion-ui/src/tests/unit/components/sidebar.test.tsx (update existing or create):
   - Test shows Tenants nav item for platform admins
   - Test hides Tenants nav item for non-platform admins

CONSTRAINTS:
- TenantSwitcher must invalidate ALL TanStack Query caches on switch
- Keep the topbar under 100 lines — extract sub-components if needed
- Follow existing shadcn/ui component patterns exactly
- Mobile responsive: tenant switcher must work on small screens
- No API calls from the switcher — reads from tenant store only

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

### Step 4: Tenant Management Pages Upgrade

**Goal:** Upgrade the tenants list to use real API data, add tenant edit form using PATCH, and add an integration guide tab to the tenant detail page.

**Why:** The tenants list page already calls `tenantsApi.listTenants()` which hits `GET /api/v1/admin/tenants`. The tenant detail page is read-only — needs an edit form. New tenant admins need to know how to integrate Bastion into their app.

```
Read AGENTS.md fully. You are the UI Agent upgrading tenant management pages in @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/admin/tenants/tenants-list.tsx — current tenants list
- apps/bastion-ui/src/pages/admin/tenants/tenant-detail.tsx — current tenant detail (read-only)
- apps/bastion-ui/src/pages/admin/tenants/tenant-create.tsx — current tenant create
- apps/bastion-ui/src/components/forms/tenant-form.tsx — current tenant form
- apps/bastion-ui/src/services/tenants-api.ts — current tenant API service
- apps/bastion-ui/src/pages/admin/users/user-detail.tsx — user detail with edit form (pattern reference)
- apps/bastion-ui/src/stores/tenant-store.ts — tenant store (for currentTenantId)

BUILD:

1. MODIFY apps/bastion-ui/src/services/tenants-api.ts:
   - Add updateTenant method:
     updateTenant(id: string, body: { name?: string; plan?: string; settings?: object }):
       return apiClient.patch(`/api/v1/admin/tenants/${id}`, body);
   - Import AdminUpdateTenantRequest from @bastion/auth-types if available

2. CREATE apps/bastion-ui/src/components/forms/tenant-edit-form.tsx:
   - React Hook Form with fields:
     - name (Input, pre-filled)
     - plan (Select: free/starter/pro/enterprise, pre-filled)
   - Props: { tenant: Tenant; onSubmit: (data) => void; isSubmitting: boolean }
   - Submit button: "Save Changes" with loading state
   - Follow the exact same form pattern as user-form.tsx

3. MODIFY apps/bastion-ui/src/pages/admin/tenants/tenant-detail.tsx:
   - Add Tabs: "Details" and "Integration Guide"
   - Details tab:
     a. Top section: Tenant name, slug (read-only chip), plan badge, status, dates
     b. Edit form: TenantEditForm below the read-only details
     c. On submit: call tenantsApi.updateTenant, invalidate queries, success toast
     d. Delete button at bottom with ConfirmDialog
   - Integration Guide tab:
     a. "Your Tenant ID" — copyable code block with the tenant ID + Copy button
     b. "Quick Start" numbered steps:
        1. Create a Client Application — link to /admin/clients/new
        2. Copy your Client ID
        3. Install the SDK — code: npm install @bastion/auth-sdk
        4. Initialize in your app — TypeScript code snippet with actual tenant ID
        5. Add authentication — code snippets for React, Fastify, Express
     c. Replace placeholders with actual tenant ID in code snippets

4. MODIFY apps/bastion-ui/src/pages/admin/tenants/tenants-list.tsx:
   - Add a "Tenant ID" column showing truncated ID with tooltip for full value
   - Add current tenant indicator: if row.id === currentTenantId, show Badge "Current"
   - Import useTenant to get currentTenantId

5. ADD tests:
   File: apps/bastion-ui/src/tests/unit/pages/tenant-detail-upgraded.test.tsx:
   - Test tenant detail renders with tabs
   - Test edit form pre-fills with tenant data
   - Test integration guide tab shows tenant ID
   - Test copy button works (mock navigator.clipboard)

   Update MSW handlers for PATCH /api/v1/admin/tenants/:id

CONSTRAINTS:
- Integration guide code snippets must be static strings (no dangerouslySetInnerHTML)
- Copy-to-clipboard uses navigator.clipboard.writeText with fallback
- Keep each page file under 300 lines
- Follow existing page patterns (PageHeader, DataTable, Card)

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

### Step 5: Permission-Aware UI

**Goal:** Create a `usePermissions` hook, conditionally show/hide UI elements, and protect routes based on permissions.

**Why:** Currently every admin page is equally accessible. With multi-tenancy, platform admins should see everything while tenant admins should only see their own tenant's resources and not the Tenants management section.

```
Read AGENTS.md fully. You are the UI Agent building permission-aware rendering for @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/stores/tenant-store.ts — has isPlatformAdmin flag
- apps/bastion-ui/src/stores/auth-store.ts — has user with sub, email, tenantId
- apps/bastion-ui/src/components/layout/sidebar.tsx — already splits nav by platform admin (Step 3)
- apps/bastion-ui/src/components/layout/protected-route.tsx — current route guard
- apps/bastion-ui/src/app.tsx — router configuration

BUILD:

1. CREATE apps/bastion-ui/src/hooks/use-permissions.ts:
   - Import useTenant and useAuth
   - Return:
     isPlatformAdmin: boolean (from tenant store)
     canManageTenants: boolean (same as isPlatformAdmin)
     canManageUsers: boolean (true for any authenticated admin)
     canManageClients: boolean (true for any authenticated admin)
     canManageRoles: boolean (true for any authenticated admin)
     currentTenantId: string | null
     userId: string | null

2. CREATE apps/bastion-ui/src/components/shared/require-permission.tsx:
   - Wrapper component that conditionally renders children based on permissions
   - Props: { permission: keyof ReturnType<typeof usePermissions>; fallback?: ReactNode; children: ReactNode }
   - If permission true, render children. If false, render fallback (default null).

3. CREATE apps/bastion-ui/src/components/layout/permission-route.tsx:
   - Route guard checking a specific permission before rendering <Outlet />
   - Props: { permission: keyof ReturnType<typeof usePermissions> }
   - If false, render an "Access Denied" page:
     Card with Shield icon, "Access Denied" title,
     "You don't have permission to access this page.",
     "Go to Dashboard" button

4. MODIFY apps/bastion-ui/src/app.tsx:
   - Import PermissionRoute
   - Wrap tenant management routes:
     { element: <PermissionRoute permission="canManageTenants" />,
       children: [
         { path: 'tenants', ... },
         { path: 'tenants/new', ... },
         { path: 'tenants/:id', ... },
       ] }

5. MODIFY apps/bastion-ui/src/pages/admin/dashboard.tsx:
   - Import usePermissions
   - Conditionally show "Total Tenants" stat card only for platform admins
   - Add "Quick Actions" section:
     Platform admin: "Create Tenant", "Manage Tenants"
     Tenant admin: "Create User", "Create Client", "Create Role"

6. ADD tests:
   File: apps/bastion-ui/src/tests/unit/hooks/use-permissions.test.ts:
   - Test isPlatformAdmin true when tenant store says so
   - Test canManageTenants true only for platform admins

   File: apps/bastion-ui/src/tests/unit/components/permission-route.test.tsx:
   - Test renders children when permission is true
   - Test renders access denied when permission is false

   File: apps/bastion-ui/src/tests/unit/components/require-permission.test.tsx:
   - Test renders children / nothing / fallback based on permission

CONSTRAINTS:
- usePermissions must be a pure hook (no API calls — reads from stores)
- Client-side checks are for UX only — server enforces real permissions via OpenFGA
- Keep the access denied page friendly and helpful
- Do not add role/permission fetching APIs

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

### Step 6: Onboarding / Integration Wizard

**Goal:** Create an optional "Getting Started" wizard page that guides new tenant admins through creating a client, obtaining credentials, and integrating the SDK.

**Why:** New tenant admins land on the dashboard but don't know how to connect their app to Bastion. A guided onboarding flow reduces friction. This is optional — shown as a prominent card on dashboard + sidebar link, never forced.

```
Read AGENTS.md fully. You are the UI Agent building the onboarding wizard for @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/admin/clients/client-create.tsx — client creation flow
- apps/bastion-ui/src/components/forms/client-form.tsx — client form
- apps/bastion-ui/src/services/clients-api.ts — client API service
- apps/bastion-ui/src/pages/auth/mfa-enroll.tsx — multi-step wizard pattern
- apps/bastion-ui/src/hooks/use-tenant.ts — current tenant context

BUILD:

1. CREATE apps/bastion-ui/src/pages/admin/getting-started.tsx:
   Multi-step wizard (similar to mfa-enroll.tsx):

   Step 1 — "Create Your First Client" (or "Choose a Client" if clients exist):
     a. Fetch existing clients via clientsApi.listClients()
     b. If clients exist: list them, let user select one, "Next" button
     c. If no clients: simplified creation form:
        - Client Name (default: "My App")
        - Client Type (Select: web/spa/mobile, default: "spa")
        - Redirect URI (default: "http://localhost:3000/callback")
        - "Create Client" button
     d. On create: call clientsApi.createClient with sensible defaults
     e. Store created/selected client in local state

   Step 2 — "Your Credentials":
     - Tenant ID: {currentTenantId} with copy button
     - Client ID: {client.id} with copy button
     - Client Secret (if returned): show ONCE with copy + warning
     - All values in monospace inside bordered boxes
     - "I've saved my credentials" checkbox + "Next" button

   Step 3 — "Install the SDK":
     - Package manager tabs: npm / pnpm / yarn
     - Code blocks with copy buttons
     - "Next" button

   Step 4 — "Add Authentication":
     - Framework tabs: React / Next.js / Fastify / Express
     - Code snippets with actual tenant ID and client ID interpolated
     - "Next" button

   Step 5 — "Test It Out":
     - Verification checklist
     - Links: "View your users", "View sessions"
     - "Go to Dashboard" button
     - Link to sample app if running

   Progress bar at top showing step 1-5.
   Each step has Back button (except step 1).

2. ADD route to apps/bastion-ui/src/app.tsx:
   { path: 'getting-started', element: <GettingStartedPage /> }

3. MODIFY apps/bastion-ui/src/components/layout/sidebar.tsx:
   - Add "Getting Started" nav item with Rocket icon at the TOP of TENANT_NAV_ITEMS
   - Import Rocket from lucide-react

4. MODIFY apps/bastion-ui/src/pages/admin/dashboard.tsx:
   - Add "Getting Started" card at top of dashboard:
     Card with Rocket icon, "Get Started with Bastion" title
     "Start Setup" button → /admin/getting-started
   - Show when user has 0 clients (or always as a helpful link)

5. ADD tests:
   File: apps/bastion-ui/src/tests/unit/pages/getting-started.test.tsx:
   - Test step 1 renders client creation form when no clients
   - Test step 1 renders client list when clients exist
   - Test step navigation works
   - Test step 2 shows credentials with copy buttons

CONSTRAINTS:
- Code snippets must be static strings with interpolated values
- Keep each step component under 150 lines — extract sub-components
- Wizard state is local (useState), not persisted — resets on navigate away
- All framework code examples must be syntactically valid TypeScript
- This wizard is OPTIONAL — never force redirect

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
```

---

### Step 7: Sample App Dynamic Tenant + Cross-App Testing

**Goal:** Update the sample-app to accept tenant ID and client ID dynamically from a setup page, removing its dependency on `VITE_TENANT_ID`.

**Why:** The sample-app currently hardcodes `VITE_TENANT_ID`. For the multi-tenant flow, a tenant admin should copy credentials from the bastion-ui integration guide and paste them into the sample app to test authentication end-to-end.

```
Read AGENTS.md fully. You are the UI Agent upgrading the sample-app for dynamic tenant configuration.

REFERENCE FILES (read ALL of these first):
- apps/sample-app/src/config/env.ts — current VITE_TENANT_ID config
- apps/sample-app/src/lib/auth-client.ts — creates bastionClient with tenantId from env
- apps/sample-app/src/stores/auth-store.ts — Zustand auth store with persist
- apps/sample-app/src/app.tsx — current routes
- apps/sample-app/src/pages/sign-in.tsx — current sign-in page
- apps/sample-app/src/pages/dashboard.tsx — current dashboard
- apps/sample-app/src/components/layout.tsx — current layout
- apps/sample-app/src/components/protected-route.tsx — route guard

BUILD:

1. CREATE apps/sample-app/src/stores/config-store.ts:
   - Zustand store with persist middleware (localStorage: 'bastion-sample-config'):
     Interface SampleConfig {
       tenantId: string;
       clientId: string;
       apiBaseUrl: string;
       isConfigured: boolean;
     }
   - State:
     tenantId: string (default: VITE_TENANT_ID from env or '')
     clientId: string (default: '')
     apiBaseUrl: string (default: '' — Vite proxy)
     isConfigured: boolean (computed: tenantId !== '' && clientId !== '')
     setConfig: (config: Partial<SampleConfig>) => void
     clearConfig: () => void

2. MODIFY apps/sample-app/src/lib/auth-client.ts:
   - Export getAuthClient() that reads config from useConfigStore
   - Create and cache the bastionClient lazily
   - When config changes, recreate the client
   - If not configured, throw a descriptive error
   - Backward compatible: if VITE_TENANT_ID set and store empty, use env var

3. CREATE apps/sample-app/src/pages/setup.tsx:
   - "Connect to Bastion" page with clean card layout
   - Fields: Tenant ID, Client ID, API Base URL (optional)
   - Pre-fill from config store if configured
   - "Save & Connect" → validates, saves, navigates to /sign-in
   - "Reset Configuration" → clears config + auth stores
   - Info: "Get these values from Bastion Admin Panel → Tenants → Integration Guide"

4. MODIFY apps/sample-app/src/app.tsx:
   - Add /setup route (public)
   - Root / redirect:
     a. Configured + authenticated → /dashboard
     b. Configured + not authenticated → /sign-in
     c. Not configured → /setup
   - Guard: if not configured, redirect to /setup

5. MODIFY apps/sample-app/src/components/layout.tsx:
   - Add "Tenant: {truncated ID}" chip in nav
   - Add "Reconfigure" link → /setup

6. MODIFY apps/sample-app/src/pages/dashboard.tsx:
   - Add "Connection Info" section: Tenant ID, Client ID, API URL
   - "Change Configuration" link → /setup

7. ADD tests:
   File: apps/sample-app/src/tests/unit/stores/config-store.test.ts:
   - Test setConfig, isConfigured, clearConfig, persistence

   File: apps/sample-app/src/tests/unit/pages/setup.test.tsx:
   - Test form renders, pre-fills, navigates on save, validates

CONSTRAINTS:
- VITE_TENANT_ID remains as fallback
- Config persists across page reloads (localStorage)
- Clearing config also clears auth state
- Backward compatible: existing flows work if VITE_TENANT_ID is set

VALIDATION:
pnpm --filter @bastion/sample-app typecheck
pnpm --filter @bastion/sample-app lint
pnpm --filter @bastion/sample-app build
pnpm --filter @bastion/sample-app test

Fix ALL issues until every command passes.
```

---

### Step 8: Test Regression Fix + Final Polish

**Goal:** Ensure all existing tests pass, fix breakages from steps 2-7, verify coverage, and polish.

**Why:** Steps 2-7 modified core files (api-client.ts, auth-store.ts, protected-route.tsx, sidebar.tsx, topbar.tsx, app.tsx) that have existing tests. These modifications may have broken test expectations.

```
Read AGENTS.md fully. You are the Test Agent ensuring quality across @bastion/bastion-ui and @bastion/sample-app.

1. RUN THE FULL TEST SUITE to identify failures:
   pnpm --filter @bastion/bastion-ui test
   pnpm --filter @bastion/sample-app test

2. For EACH failing test, read the test file AND the source file it tests.
   Understand what changed in Steps 2-7 and update the test accordingly:

   Common breakages to look for:
   a. api-client.test.ts — buildHeaders now reads registerTenantCallback instead of env.tenantId
   b. auth-store.test.ts — signIn/signUp now also call tenant store methods
   c. protected-route.test.tsx — now checks tenant context loading state
   d. sidebar tests — nav items split by permission
   e. topbar tests — now includes TenantSwitcher and PlatformAdminBadge
   f. tenants-list.test.tsx — now has "Current" badge
   g. dashboard.test.tsx — now has getting started card and permission-based stat cards

3. Fix ALL existing test mocks:
   - Ensure apps/bastion-ui/src/tests/mocks/handlers.ts has handlers for ALL new endpoints
   - Ensure MSW server setup is correct

4. RUN COVERAGE:
   pnpm --filter @bastion/bastion-ui test:coverage
   Coverage must be >= 90% statements.
   If below threshold, add tests for new code from Steps 2-7.

5. FINAL UI POLISH:
   a. Loading states: all pages show skeletons while loading
   b. Error states: all API errors show toast messages
   c. Responsive design: tenant switcher, sidebar, new pages work on mobile
   d. Dark mode: all new components respect dark mode CSS variables
   e. Empty states: getting-started, tenant switcher, permission denied look good when empty

6. Update apps/bastion-ui/README.md:
   - Multi-tenant support: tenant switcher, dynamic tenant context
   - Permission-aware UI: platform admin vs tenant admin
   - Getting Started wizard
   - VITE_TENANT_ID is now OPTIONAL
   - New routes: /admin/getting-started

7. Update apps/sample-app/README.md:
   - New setup page (/setup)
   - VITE_TENANT_ID optional
   - Cross-app testing flow

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test
pnpm --filter @bastion/bastion-ui test:coverage
pnpm --filter @bastion/sample-app typecheck
pnpm --filter @bastion/sample-app lint
pnpm --filter @bastion/sample-app build
pnpm --filter @bastion/sample-app test
pnpm --filter @bastion/auth-server test
pnpm typecheck && pnpm lint

Fix ALL issues until EVERY command passes with zero errors.

DONE WHEN:
- All existing 90+ tests pass
- All new tests from Steps 2-7 pass
- Coverage >= 90% statements in bastion-ui
- Zero TypeScript errors across entire monorepo
- Zero lint warnings/errors
- All apps build successfully
```

---

## Section 2: Browser Tests

> All tests require: auth-server (:3000), bastion-ui (:5173), and optionally sample-app (:5174) + sample-api (:4000) running.
> Docker infrastructure must be up (Postgres, Valkey, OpenFGA).
> The runner script auto-starts services and kills any processes on used ports before test steps.

---

### Step 9: Test — Login + Tenant Context

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Sign in as a user, verify the dashboard loads, verify the tenant switcher appears and shows the correct tenant.

PRECONDITION: Auth-server running on :3000, bastion-ui running on :5173, Docker infrastructure up. At least one user exists (create via sign-up if needed).

STEPS:
1. Navigate to http://localhost:5173/sign-up
   - Create a new account:
     Email: mt-test-{timestamp}@bastion.dev (use Date.now() for timestamp)
     Password: MultiTenant123!
     Display Name: MT Test User
   → VERIFY: Redirected to dashboard after sign-up

2. Check the topbar:
   → VERIFY: Tenant switcher is visible showing a tenant name (not empty, not "Select Tenant")
   → VERIFY: If user is first in tenant, "Platform Admin" badge may appear

3. Check the dashboard:
   → VERIFY: Dashboard loads without 403 or 500 errors
   → VERIFY: Stat cards show data (at least Total Users >= 1)
   → VERIFY: "Getting Started" card appears (new tenant with 0 clients)

4. Check the sidebar:
   → VERIFY: Navigation items visible: Dashboard, Getting Started, Users, Clients, Roles, Sessions, Settings

5. Click the tenant switcher dropdown:
   → VERIFY: Dropdown opens showing available tenants
   → VERIFY: Current tenant has a check mark indicator

IF ANY STEP FAILS:
1. Take a screenshot
2. Check auth-server logs: read /tmp/auth-server.log (last 50 lines)
3. Check browser console for errors (use list_console_messages)
4. Read relevant source files to identify the issue
5. Fix the code
6. Run: pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
7. Restart services if backend changed
8. Re-test

DONE WHEN: Sign-in succeeds, tenant switcher shows correct tenant, dashboard loads with data.
```

---

### Step 10: Test — Tenant Management Flow

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create a new tenant, verify it appears in the tenant list, edit settings, switch to it.

PRECONDITION: Signed in as a platform admin (from Step 9).

STEPS:
1. Navigate to http://localhost:5173/admin/tenants
   → VERIFY: Tenants list page loads
   → VERIFY: At least one tenant visible

2. Click "Create Tenant" button
   → VERIFY: Tenant creation form appears

3. Fill: Name "Test Organization", Slug "test-org", Plan "pro". Submit.
   → VERIFY: Success toast
   → VERIFY: Redirected to tenant detail or list

4. If on tenant detail, verify:
   → VERIFY: Name shows "Test Organization", plan badge "pro"
   → VERIFY: Tabs visible: "Details" and "Integration Guide"

5. Click "Integration Guide" tab:
   → VERIFY: Tenant ID displayed in copyable code block
   → VERIFY: Quick Start steps visible with SDK code snippets

6. Open tenant switcher in topbar:
   → VERIFY: "Test Organization" appears as option
   Click it to switch
   → VERIFY: Toast "Switched to Test Organization"
   → VERIFY: Dashboard data refreshes

7. Navigate to /admin/users
   → VERIFY: Users list loads (may be empty for new tenant)

IF ANY STEP FAILS:
1. Take screenshot, check logs, check console errors
2. Fix code, validate, restart if needed, re-test

DONE WHEN: Create tenant → appears in list → integration guide shows → switch context works → data refreshes.
```

---

### Step 11: Test — Client Creation + Integration Guide

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create an OAuth client, verify credentials shown, verify integration guide.

PRECONDITION: Signed in as platform admin, on "Test Organization" tenant (from Step 10).

STEPS:
1. Navigate to http://localhost:5173/admin/clients
   → VERIFY: Clients list page loads

2. Click "Create Client", fill:
   - Name: My Test App
   - Type: spa
   - Redirect URI: http://localhost:3001/callback
   Submit.
   → VERIFY: Client created successfully
   → VERIFY: Client ID displayed (UUID)
   → VERIFY: If client secret shown, warning to save it

3. Go back to clients list:
   → VERIFY: "My Test App" appears with type "spa"

4. Click "My Test App":
   → VERIFY: Client detail shows configuration

5. Navigate to Getting Started wizard (/admin/getting-started):
   → VERIFY: Wizard loads
   → VERIFY: Step 1 shows existing client "My Test App" as selectable option
   Select it, click Next
   → VERIFY: Step 2 shows Tenant ID and Client ID with copy buttons
   → VERIFY: Values are real (not placeholders)

IF ANY STEP FAILS:
1. Take screenshot, check logs, fix, validate, re-test

DONE WHEN: Client created, credentials visible, Getting Started wizard shows correct info.
```

---

### Step 12: Test — Sample App Integration

```
You are the QA Agent. Use your browser tool to test cross-app integration.
Base URLs: bastion-ui at http://localhost:5173, sample-app at http://localhost:5174

Read AGENTS.md before starting.

TEST CASE: Use credentials from bastion-ui to configure sample app, then sign in.

PRECONDITION: bastion-ui, auth-server, sample-app all running. A tenant and client exist from Steps 10-11.

STEPS:
1. From bastion-ui, note:
   - The Tenant ID (from /admin/tenants → detail → Integration Guide)
   - The Client ID (from /admin/clients → "My Test App")

2. Navigate to http://localhost:5174
   → VERIFY: Redirected to /setup page (if not configured) or home

3. On /setup page:
   - Enter Tenant ID, Client ID, leave API Base URL empty
   Click "Save & Connect"
   → VERIFY: Redirected to /sign-in

4. Create a user in bastion-ui for this tenant if needed:
   Switch to bastion-ui, navigate to /admin/users → Create User:
   Email: sample-user@test-org.dev, Password: SampleUser123!, Display Name: Sample User

5. Back in sample-app, sign in:
   Email: sample-user@test-org.dev, Password: SampleUser123!
   → VERIFY: Signed in successfully
   → VERIFY: Redirected to /dashboard

6. Check sample-app dashboard:
   → VERIFY: User info visible
   → VERIFY: Tenant context matches configured tenant

IF ANY STEP FAILS:
1. Check sample-app on port 5174
2. Check browser console for CORS errors
3. Check config store in localStorage
4. Fix, validate, restart, re-test

DONE WHEN: Sample app configured with bastion-ui credentials → sign-in works → correct tenant context.
```

---

### Step 13: Test — Permission Isolation

```
You are the QA Agent. Use your browser tool to test permission isolation.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Sign in as a regular tenant user (NOT platform admin), verify restricted access.

PRECONDITION: "Test Organization" tenant exists. A non-platform-admin user exists in it.

STEPS:
1. Sign out of current session in bastion-ui
   → VERIFY: Redirected to /sign-in

2. If needed, create a non-admin user in "Test Organization":
   Sign in as platform admin → switch to "Test Organization" tenant →
   /admin/users → Create User: email: regular@test-org.dev, password: RegularUser123!

3. Sign out, then sign in as: regular@test-org.dev / RegularUser123!
   → VERIFY: Dashboard loads

4. Check sidebar:
   → VERIFY: "Tenants" nav item is NOT visible
   → VERIFY: Other items visible: Dashboard, Users, Clients, Roles, Sessions, Settings

5. Check topbar:
   → VERIFY: Tenant switcher shows "Test Organization" (only tenant)
   → VERIFY: "Platform Admin" badge is NOT visible

6. Navigate directly to http://localhost:5173/admin/tenants
   → VERIFY: Access Denied page OR redirect to dashboard
   → VERIFY: No crash or blank page

7. Navigate to /admin/users
   → VERIFY: Can see users in "Test Organization"

8. Navigate to /admin/clients
   → VERIFY: Can view clients

9. Navigate to /admin/roles
   → VERIFY: Can view roles

IF ANY STEP FAILS:
1. Take screenshot
2. Check OpenFGA tuples for the user
3. Check isPlatformAdmin logic
4. Check PermissionRoute
5. Fix, validate, restart, re-test

DONE WHEN:
- Non-platform-admin cannot see Tenants section
- Non-platform-admin cannot navigate to /admin/tenants
- Non-platform-admin CAN manage their own tenant's resources
```

---

## Appendix: Running This PromptBook

```bash
# Start infrastructure (Docker: Postgres, Valkey, OpenFGA)
docker compose -f docker/docker-compose.yml up -d

# Run all steps (build first, then tests)
./scripts/run-promptbook-multitenant.sh

# Run only build prompts (Steps 1-8)
./scripts/run-promptbook-multitenant.sh --build-only

# Run only test prompts (Steps 9-13) — services auto-started
./scripts/run-promptbook-multitenant.sh --tests-only

# Run a single step
./scripts/run-promptbook-multitenant.sh --step 3

# Check current status
./scripts/run-promptbook-multitenant.sh --status

# Reset and start fresh
./scripts/run-promptbook-multitenant.sh --reset

# Retry failed steps
./scripts/run-promptbook-multitenant.sh --retry
```

## Appendix: Dependency Graph

```
Step 1 (Backend: Me endpoints)
  └── Step 2 (Tenant Store + Dynamic API Client)
       └── Step 3 (Tenant Switcher UI + Layout)
            ├── Step 4 (Tenant Pages Upgrade)
            └── Step 5 (Permission-Aware UI)
                 └── Step 6 (Onboarding Wizard)
                      └── Step 7 (Sample App Dynamic Tenant)
                           └── Step 8 (Regression Fix + Polish)
                                ├── Step 9 (Test: Login + Tenant Context)
                                │    └── Step 10 (Test: Tenant Management)
                                │         └── Step 11 (Test: Client + Integration Guide)
                                │              └── Step 12 (Test: Sample App Integration)
                                └── Step 13 (Test: Permission Isolation)
```

## Appendix: Files Modified Summary

### New Files
- `apps/bastion-ui/src/stores/tenant-store.ts`
- `apps/bastion-ui/src/hooks/use-tenant.ts`
- `apps/bastion-ui/src/hooks/use-permissions.ts`
- `apps/bastion-ui/src/components/shared/tenant-switcher.tsx`
- `apps/bastion-ui/src/components/shared/platform-admin-badge.tsx`
- `apps/bastion-ui/src/components/shared/require-permission.tsx`
- `apps/bastion-ui/src/components/layout/permission-route.tsx`
- `apps/bastion-ui/src/components/forms/tenant-edit-form.tsx`
- `apps/bastion-ui/src/pages/admin/getting-started.tsx`
- `apps/sample-app/src/stores/config-store.ts`
- `apps/sample-app/src/pages/setup.tsx`

### Modified Files
- `packages/auth-types/src/api/admin-requests.ts` (add adminUpdateTenantRequestSchema)
- `packages/auth-types/src/index.ts` (export new schema)
- `apps/auth-server/src/routes/admin.ts` (add me routes + PATCH tenants)
- `apps/auth-server/src/services/admin-service.ts` (add getCurrentUser, getUserTenants, updateTenant)
- `apps/bastion-ui/src/lib/api-client.ts` (dynamic tenant ID)
- `apps/bastion-ui/src/stores/auth-store.ts` (trigger tenant fetch after login)
- `apps/bastion-ui/src/components/layout/protected-route.tsx` (check tenant context)
- `apps/bastion-ui/src/components/layout/topbar.tsx` (add TenantSwitcher)
- `apps/bastion-ui/src/components/layout/sidebar.tsx` (permission-based nav)
- `apps/bastion-ui/src/pages/admin/dashboard.tsx` (getting started card + permissions)
- `apps/bastion-ui/src/pages/admin/tenants/tenants-list.tsx` (current tenant badge)
- `apps/bastion-ui/src/pages/admin/tenants/tenant-detail.tsx` (edit + integration guide)
- `apps/bastion-ui/src/services/tenants-api.ts` (add updateTenant)
- `apps/bastion-ui/src/app.tsx` (new routes + permission routes)
- `apps/sample-app/src/lib/auth-client.ts` (dynamic config)
- `apps/sample-app/src/app.tsx` (setup route)
- `apps/sample-app/src/components/layout.tsx` (tenant indicator)
- `apps/sample-app/src/pages/dashboard.tsx` (connection info)

---

_End of PromptBook-MultiTenant.md — Execute in order. Each step builds on the previous._

# PromptBook-PlatformAdmin.md — Platform Admin Promote/Demote & Cross-Tenant Views

> **Purpose:** Add platform admin promotion/demotion, cross-tenant data views, and session
> revocation on demote. Extends the multi-tenant admin panel with the ability to elevate
> users to platform admin status, view all users/clients across tenants, and ensure
> security by revoking sessions when demoting.
>
> Executed by `scripts/run-promptbook-platform-admin.sh`.
>
> **Section 1 (Steps 1-7):** Build prompts — backend endpoints, UI pages, cross-tenant views.
> **Section 2 (Steps 8-13):** Test prompts — browser-based QA via Chrome extension.

---

## Section 1: Build Steps

---

### Step 1: Backend — Promote/Demote Platform Admin

**Goal:** Add `POST /api/v1/admin/users/:id/promote-platform-admin` and `POST /api/v1/admin/users/:id/demote-platform-admin` endpoints that write/delete OpenFGA tuples to grant or revoke platform admin access. Add `isPlatformAdmin` to user detail response.

**Why:** Currently there is no way to promote or demote a user to/from platform admin through the API. The only platform admin is bootstrapped via seed data or manual OpenFGA tuple creation. Tenant admins need the ability to manage who has platform-wide access.

```
Read AGENTS.md fully. You are the API Agent adding promote/demote platform admin endpoints to @bastion/auth-server.

CONTEXT:
Platform admin status is represented in OpenFGA as a tuple:
  user:{userId} → admin → system:platform
The authzClient (packages/auth-authz/src/client/openfga-client.ts) already has writeTuple()
and deleteTuple() methods that accept a RelationshipTuple { user, relation, object }.
The existing permission check for platform-level operations uses:
  checkPermission(authzClient, userId, 'can_manage_tenants', 'system:platform')
Only existing platform admins should be able to promote or demote other users.

REFERENCE FILES (read these first):
- apps/auth-server/src/routes/admin.ts — existing admin route patterns, extractContext, checkPermission
- apps/auth-server/src/services/admin-service.ts — existing service patterns, AdminService interface
- packages/auth-authz/src/client/openfga-client.ts — writeTuple(), deleteTuple(), check() methods
- packages/auth-authz/src/types.ts — RelationshipTuple type definition
- packages/auth-db/src/queries/user-queries.ts — findUserById()

BUILD:

1. ADD isPlatformAdmin check to AdminService:
   File: apps/auth-server/src/services/admin-service.ts
   - Add method to the AdminService interface:
     readonly checkIsPlatformAdmin: (userId: string) => Promise<boolean>;
   - Implement checkIsPlatformAdminOp:
     a. Call authzClient.check({ user: `user:${userId}`, relation: 'admin', object: 'system:platform' })
     b. Return the boolean result
     c. On authzClient error, return false (fail closed, log warning)

2. ADD promoteToPlatformAdmin to AdminService:
   File: apps/auth-server/src/services/admin-service.ts
   - Add method to interface:
     readonly promoteToPlatformAdmin: (
       targetUserId: string,
       actorId: string,
     ) => Promise<Record<string, unknown>>;
   - Implement promoteToPlatformAdminOp:
     a. findUserById(db, targetUserId) — throw NotFoundError if missing
     b. Check if already platform admin via checkIsPlatformAdmin — if yes, throw
        ValidationError('User is already a platform admin', 'ALREADY_PLATFORM_ADMIN', 409)
     c. Call authzClient.writeTuple({
          user: `user:${targetUserId}`,
          relation: 'admin',
          object: 'system:platform',
        })
     d. insertAuditLog with action 'admin.user.promoted_platform_admin',
        context: { targetUserId, actorId }
     e. Return sanitizeUser(user) with isPlatformAdmin: true added

3. ADD demotePlatformAdmin to AdminService:
   File: apps/auth-server/src/services/admin-service.ts
   - Add method to interface:
     readonly demotePlatformAdmin: (
       targetUserId: string,
       actorId: string,
     ) => Promise<Record<string, unknown>>;
   - Implement demotePlatformAdminOp:
     a. findUserById(db, targetUserId) — throw NotFoundError if missing
     b. Check if actually a platform admin — if not, throw
        ValidationError('User is not a platform admin', 'NOT_PLATFORM_ADMIN', 409)
     c. Prevent self-demotion: if targetUserId === actorId, throw
        ValidationError('Cannot demote yourself', 'SELF_DEMOTION_DENIED', 403)
     d. Call authzClient.deleteTuple({
          user: `user:${targetUserId}`,
          relation: 'admin',
          object: 'system:platform',
        })
     e. insertAuditLog with action 'admin.user.demoted_platform_admin',
        context: { targetUserId, actorId }
     f. Return sanitizeUser(user) with isPlatformAdmin: false added

4. MODIFY getUser in AdminService (or the GET /admin/users/:id route handler):
   - After fetching user by ID, also call checkIsPlatformAdmin(userId)
   - Include isPlatformAdmin: boolean in the returned user object
   - This enriches the existing user detail response without changing the DB schema

5. ADD routes in apps/auth-server/src/routes/admin.ts:

   a. POST /api/v1/admin/users/:id/promote-platform-admin:
      - Extract context via extractContext(request)
      - checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform')
      - Call adminService.promoteToPlatformAdmin(id, user.sub)
      - Return { data: result }

   b. POST /api/v1/admin/users/:id/demote-platform-admin:
      - Extract context via extractContext(request)
      - checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform')
      - Call adminService.demotePlatformAdmin(id, user.sub)
      - Return { data: result }

6. ADD tests:
   File: apps/auth-server/tests/unit/routes/admin-platform-admin.test.ts
   - Test POST promote returns 200 and writes OpenFGA tuple
   - Test POST promote returns 409 when user already platform admin
   - Test POST promote returns 404 for nonexistent user
   - Test POST promote returns 403 without can_manage_tenants permission
   - Test POST demote returns 200 and deletes OpenFGA tuple
   - Test POST demote returns 409 when user not platform admin
   - Test POST demote returns 403 when actor tries self-demotion
   - Test GET /admin/users/:id includes isPlatformAdmin field

   File: apps/auth-server/tests/unit/services/admin-service-platform-admin.test.ts
   - Test checkIsPlatformAdmin returns true when FGA tuple exists
   - Test checkIsPlatformAdmin returns false when FGA tuple missing
   - Test promoteToPlatformAdmin writes correct tuple
   - Test demotePlatformAdmin deletes correct tuple
   - Test demotePlatformAdmin prevents self-demotion

CONSTRAINTS:
- Only platform admins (can_manage_tenants on system:platform) can promote/demote
- A platform admin cannot demote themselves (prevents lockout)
- Use existing extractContext and checkPermission patterns from admin.ts
- The OpenFGA tuple format is: user:{userId} → admin → system:platform
- isPlatformAdmin is derived from OpenFGA check, NOT stored in the database
- Audit logs must be written for both promote and demote actions
- No raw SQL — use existing Drizzle queries
- Secrets never in logs or error messages

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm --filter @bastion/auth-server typecheck && pnpm lint

DONE WHEN:
- POST /api/v1/admin/users/:id/promote-platform-admin writes FGA tuple and returns enriched user
- POST /api/v1/admin/users/:id/demote-platform-admin deletes FGA tuple and returns enriched user
- GET /api/v1/admin/users/:id includes isPlatformAdmin in the response
- Self-demotion is prevented
- All existing tests still pass
- All new endpoints have tests covering happy path and error cases
```

---

### Step 2: Backend — Cross-Tenant Platform Endpoints

**Goal:** Add `GET /api/v1/admin/platform/stats`, `GET /api/v1/admin/platform/users`, and `GET /api/v1/admin/platform/clients` endpoints that aggregate data across all tenants for platform admins.

**Why:** Platform admins currently see data scoped to a single tenant. They need a global view: total counts across the platform, and the ability to browse users and clients from all tenants with tenant attribution. The existing per-tenant queries (`listUsersByTenant`, `findClientAppsByTenant`) filter by `tenantId` — we need new cross-tenant queries.

```
Read AGENTS.md fully. You are the DB Agent and API Agent creating cross-tenant platform queries and endpoints.

CONTEXT:
Platform admins need global visibility. Currently all list queries are scoped to a single tenant
(e.g., listUsersByTenant, findClientAppsByTenant). We need new Drizzle queries that operate
across all tenants and join with the tenants table to include tenant metadata.

Existing Drizzle table schemas:
- packages/auth-db/src/schema/users.ts — users table with tenantId FK
- packages/auth-db/src/schema/tenants.ts — tenants table
- packages/auth-db/src/schema/client-apps.ts — clientApps table with tenantId FK
- packages/auth-db/src/schema/roles.ts — roles table with tenantId FK
- packages/auth-db/src/schema/sessions.ts — sessions table with userId FK
- packages/auth-db/src/schema/refresh-tokens.ts — refreshTokens table with userId FK

REFERENCE FILES (read these first):
- packages/auth-db/src/queries/user-queries.ts — listUsersByTenant pattern (pagination, count)
- packages/auth-db/src/queries/client-app-queries.ts — findClientAppsByTenant pattern
- packages/auth-db/src/queries/tenant-queries.ts — listTenants pattern
- packages/auth-db/src/queries/session-queries.ts — session query patterns
- packages/auth-db/src/queries/index.ts — barrel export file
- packages/auth-db/src/schema/index.ts — all schema exports
- apps/auth-server/src/services/admin-service.ts — AdminService interface pattern
- apps/auth-server/src/routes/admin.ts — route registration pattern

BUILD:

1. CREATE packages/auth-db/src/queries/platform-queries.ts:
   All queries are cross-tenant (no tenantId filter). Follow existing query patterns.

   a. countAllUsers(db) → SELECT COUNT(*) FROM users
      Returns number

   b. countAllClients(db) → SELECT COUNT(*) FROM client_apps
      Returns number

   c. countAllRoles(db) → SELECT COUNT(*) FROM roles
      Returns number

   d. countAllSessions(db) → SELECT COUNT(*) FROM sessions WHERE expires_at > NOW()
      Returns number (only active sessions)

   e. countAllTenants(db) → SELECT COUNT(*) FROM tenants
      Returns number

   f. listAllUsers(db, page, limit) → JOIN users with tenants:
      SELECT users.*, tenants.name as tenant_name, tenants.slug as tenant_slug
      FROM users
      LEFT JOIN tenants ON users.tenant_id = tenants.id
      ORDER BY users.created_at DESC
      LIMIT $limit OFFSET ($page - 1) * $limit
      Also return total count for pagination

   g. listAllClients(db, page, limit) → JOIN client_apps with tenants:
      SELECT client_apps.*, tenants.name as tenant_name, tenants.slug as tenant_slug
      FROM client_apps
      LEFT JOIN tenants ON client_apps.tenant_id = tenants.id
      ORDER BY client_apps.created_at DESC
      LIMIT $limit OFFSET ($page - 1) * $limit
      Also return total count for pagination

   Use Drizzle's .leftJoin() and .select() with column aliases.
   Use sql<number>`count(*)` for count queries with proper Drizzle patterns.

2. UPDATE packages/auth-db/src/queries/index.ts:
   - Export all functions from platform-queries.ts:
     export { countAllUsers, countAllClients, countAllRoles, countAllSessions,
       countAllTenants, listAllUsers, listAllClients } from './platform-queries.js';

3. ADD platform methods to AdminService:
   File: apps/auth-server/src/services/admin-service.ts

   a. Add to interface:
     readonly getPlatformStats: () => Promise<Record<string, unknown>>;
     readonly listPlatformUsers: (page: number, limit: number) => Promise<Record<string, unknown>>;
     readonly listPlatformClients: (page: number, limit: number) => Promise<Record<string, unknown>>;

   b. Implement getPlatformStatsOp:
     - Call all five count functions in parallel using Promise.all
     - Return { totalUsers, totalClients, totalRoles, totalSessions, totalTenants }

   c. Implement listPlatformUsersOp:
     - Call listAllUsers(db, page, limit)
     - Return { data: users.map(sanitizeUser), pagination: { page, limit, total, totalPages } }
     - Each user object should include tenantName and tenantSlug from the join

   d. Implement listPlatformClientsOp:
     - Call listAllClients(db, page, limit)
     - Return { data: clients, pagination: { page, limit, total, totalPages } }
     - Each client object should include tenantName and tenantSlug from the join

4. ADD routes in apps/auth-server/src/routes/admin.ts:
   Add under a comment: // --- Platform Admin Endpoints ---

   a. GET /api/v1/admin/platform/stats:
      - checkPermission(authzClient, user.sub, 'can_read_tenants', 'system:platform')
        (If can_read_tenants does not exist in the FGA model, use 'can_manage_tenants' instead)
      - Call adminService.getPlatformStats()
      - Return { data: stats }

   b. GET /api/v1/admin/platform/users?page=1&limit=20:
      - checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform')
      - Parse query params: page (default 1), limit (default 20, max 100)
      - Call adminService.listPlatformUsers(page, limit)
      - Return result directly (already has { data, pagination })

   c. GET /api/v1/admin/platform/clients?page=1&limit=20:
      - checkPermission(authzClient, user.sub, 'can_manage_tenants', 'system:platform')
      - Parse query params same as above
      - Call adminService.listPlatformClients(page, limit)
      - Return result directly

5. ADD tests:
   File: packages/auth-db/tests/unit/queries/platform-queries.test.ts
   - Test countAllUsers returns a number
   - Test countAllTenants returns a number
   - Test listAllUsers returns users with tenant info
   - Test listAllUsers pagination works correctly
   - Test listAllClients returns clients with tenant info

   File: apps/auth-server/tests/unit/routes/admin-platform-endpoints.test.ts
   - Test GET /admin/platform/stats returns all count fields
   - Test GET /admin/platform/stats requires platform admin permission
   - Test GET /admin/platform/users returns paginated users with tenant info
   - Test GET /admin/platform/users respects page and limit params
   - Test GET /admin/platform/clients returns paginated clients with tenant info
   - Test all endpoints return 403 for non-platform admins

   File: apps/auth-server/tests/unit/services/admin-service-platform.test.ts
   - Test getPlatformStats calls all count queries in parallel
   - Test listPlatformUsers returns correctly shaped response
   - Test listPlatformClients returns correctly shaped response

CONSTRAINTS:
- All cross-tenant queries MUST go through Drizzle — no raw SQL
- Count queries should use Drizzle's sql`count(*)` pattern
- Join queries must LEFT JOIN (a user might belong to a deleted tenant)
- Pagination defaults: page=1, limit=20, max limit=100
- Only platform admins can access these endpoints
- Follow existing query patterns exactly (return types, error handling)
- Sanitize user data before returning (use existing sanitizeUser)

VALIDATION:
pnpm --filter @bastion/auth-db test && pnpm --filter @bastion/auth-server test && pnpm typecheck

DONE WHEN:
- GET /api/v1/admin/platform/stats returns { totalUsers, totalClients, totalRoles, totalSessions, totalTenants }
- GET /api/v1/admin/platform/users returns paginated users with tenant name/slug
- GET /api/v1/admin/platform/clients returns paginated clients with tenant name/slug
- All count queries work correctly
- All join queries include tenant metadata
- All existing tests still pass
```

---

### Step 3: UI — Platform Dashboard Upgrade

**Goal:** Show a "Platform Overview" section with aggregated stats on the admin dashboard when the user is a platform admin, and add links to cross-tenant views.

**Why:** Platform admins currently see the same dashboard as tenant admins with per-tenant stats only. They need a global view showing total counts across all tenants to understand platform health. The existing dashboard (apps/bastion-ui/src/pages/admin/dashboard.tsx) already uses `usePermissions` and has `StatCard` and `QuickAction` patterns.

```
Read AGENTS.md fully. You are the UI Agent upgrading the admin dashboard for platform admin views in @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/admin/dashboard.tsx — current dashboard with StatCard, QuickAction, usePermissions
- apps/bastion-ui/src/hooks/use-permissions.ts — isPlatformAdmin, canManageTenants flags
- apps/bastion-ui/src/services/tenants-api.ts — existing tenant API service pattern
- apps/bastion-ui/src/lib/api-client.ts — apiClient.get/post pattern
- apps/bastion-ui/src/components/shared/require-permission.tsx — permission wrapper component

BUILD:

1. CREATE apps/bastion-ui/src/services/platform-api.ts:
   - Import apiClient from '@/lib/api-client'
   - Define PlatformStats interface:
     { totalUsers: number; totalClients: number; totalRoles: number;
       totalSessions: number; totalTenants: number }
   - Define PlatformUser interface:
     { id: string; email: string; displayName: string; status: string;
       tenantId: string; tenantName: string; tenantSlug: string;
       createdAt: string; updatedAt: string }
   - Define PlatformClient interface:
     { id: string; name: string; type: string; tenantId: string;
       tenantName: string; tenantSlug: string; createdAt: string }
   - Export platformApi object with methods:
     getPlatformStats(): Promise<{ data: PlatformStats }>
       → apiClient.get('/api/v1/admin/platform/stats')
     listPlatformUsers(page = 1, limit = 20): Promise<PaginatedResponse<PlatformUser>>
       → apiClient.get(`/api/v1/admin/platform/users?page=${page}&limit=${limit}`)
     listPlatformClients(page = 1, limit = 20): Promise<PaginatedResponse<PlatformClient>>
       → apiClient.get(`/api/v1/admin/platform/clients?page=${page}&limit=${limit}`)

2. MODIFY apps/bastion-ui/src/pages/admin/dashboard.tsx:
   - Import platformApi from '@/services/platform-api'
   - Import Globe (or BarChart3) icon from lucide-react for platform section
   - Add a new useQuery for platform stats (only when isPlatformAdmin):
     const platformStatsQuery = useQuery({
       queryKey: ['platform', 'stats'],
       queryFn: () => platformApi.getPlatformStats(),
       enabled: isPlatformAdmin,
     });
   - BEFORE the existing per-tenant stats section, add a "Platform Overview" section:
     Wrapped in <RequirePermission permission="canManageTenants">
     a. Section heading: "Platform Overview" with Globe icon
     b. Grid of StatCards:
        - Total Users (all tenants) — Users icon
        - Total Clients (all tenants) — KeyRound icon
        - Total Roles (all tenants) — Shield icon
        - Active Sessions (all tenants) — MonitorSmartphone icon
        - Total Tenants — Building2 icon
     c. Below stats, add two quick action links:
        - "View all users" → /admin/users (with query param ?view=all-tenants or via state)
        - "View all clients" → /admin/clients (same)
   - Rename the existing stats section heading to "Current Tenant" (add text-muted-foreground subtitle
     showing the current tenant name from useTenant)
   - Add a <Separator /> between Platform Overview and Current Tenant sections

3. ADD tests:
   File: apps/bastion-ui/src/tests/unit/pages/dashboard-platform.test.tsx
   - Test platform overview section renders when isPlatformAdmin is true
   - Test platform overview section is hidden when isPlatformAdmin is false
   - Test platform stats query is only enabled for platform admins
   - Test "View all users" and "View all clients" links are present for platform admins
   - Test "Current Tenant" section still renders for all users

   Update MSW handlers in apps/bastion-ui/src/tests/mocks/handlers.ts:
   - Add handler for GET /api/v1/admin/platform/stats:
     Return { data: { totalUsers: 42, totalClients: 8, totalRoles: 12,
       totalSessions: 156, totalTenants: 3 } }

CONSTRAINTS:
- Platform overview section only renders when isPlatformAdmin is true
- Use existing StatCard component pattern (do not create new components)
- Platform stats query must have enabled: isPlatformAdmin to avoid 403 errors for non-admins
- Keep dashboard.tsx under 300 lines — extract platform section into a sub-component if needed
- The "Current Tenant" section must remain visible for all users including platform admins
- Follow existing import and code patterns in dashboard.tsx

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

DONE WHEN:
- Platform admins see "Platform Overview" section with aggregated stats at the top
- Non-platform admins see no platform section
- "Current Tenant" section appears below for all users
- Links to cross-tenant user/client views are present for platform admins
- All existing tests still pass
```

---

### Step 4: UI — Cross-Tenant User & Client Lists

**Goal:** Add an "All Tenants" tab to users-list.tsx and clients-list.tsx that shows data from all tenants with tenant attribution, visible only to platform admins.

**Why:** Platform admins need to browse users and clients across all tenants from a single view. The current list pages only show data for the currently selected tenant. Adding a tabbed interface lets platform admins toggle between scoped and global views.

```
Read AGENTS.md fully. You are the UI Agent adding cross-tenant tabs to user and client list pages in @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/admin/users/users-list.tsx — current users list page
- apps/bastion-ui/src/pages/admin/clients/clients-list.tsx — current clients list page
- apps/bastion-ui/src/services/platform-api.ts — platformApi with listPlatformUsers, listPlatformClients (created in Step 3)
- apps/bastion-ui/src/services/users-api.ts — usersApi.listUsers (current tenant scoped)
- apps/bastion-ui/src/services/clients-api.ts — clientsApi.listClients (current tenant scoped)
- apps/bastion-ui/src/hooks/use-permissions.ts — isPlatformAdmin flag
- apps/bastion-ui/src/components/ui/badge.tsx — Badge component
- apps/bastion-ui/src/components/ui/tabs.tsx — Tabs component (Radix UI tabs from shadcn)
- apps/bastion-ui/src/components/ui/select.tsx — Select component for filters

BUILD:

1. MODIFY apps/bastion-ui/src/pages/admin/users/users-list.tsx:
   - Import Tabs, TabsContent, TabsList, TabsTrigger from '@/components/ui/tabs'
   - Import Badge from '@/components/ui/badge'
   - Import usePermissions from '@/hooks/use-permissions'
   - Import platformApi from '@/services/platform-api'
   - Import Select, SelectContent, SelectItem, SelectTrigger, SelectValue from '@/components/ui/select'
   - Import tenantsApi from '@/services/tenants-api'

   a. Wrap the existing list content in Tabs:
      - If isPlatformAdmin: show Tabs with "Current Tenant" (default) and "All Tenants" tabs
      - If not platform admin: render the existing list without tabs (unchanged behavior)

   b. "Current Tenant" tab content:
      - Exactly the existing users list (move existing content here)
      - No changes to existing functionality

   c. "All Tenants" tab content:
      - New useQuery with queryKey: ['platform', 'users', page, limit]
      - queryFn: platformApi.listPlatformUsers(page, limit)
      - enabled: activeTab === 'all-tenants'
      - Table columns: Name, Email, Status, Tenant (new), Created
      - "Tenant" column shows: Badge with tenant name, tooltip with tenant slug
      - Add tenant filter dropdown above the table:
        * Fetch tenant list via tenantsApi.listTenants()
        * Select component: "All Tenants" (default) + each tenant name
        * When a tenant is selected, filter the displayed list client-side
          (or pass as query param if the backend supports it)
      - Pagination: same DataTable pagination pattern as current tenant view
      - Each row links to /admin/users/:id (same detail page)

   d. Track active tab in local state: const [activeTab, setActiveTab] = useState('current-tenant')

2. MODIFY apps/bastion-ui/src/pages/admin/clients/clients-list.tsx:
   Same pattern as users-list.tsx:

   a. If isPlatformAdmin: show Tabs with "Current Tenant" and "All Tenants"
   b. "Current Tenant" tab: existing client list
   c. "All Tenants" tab:
      - useQuery with queryKey: ['platform', 'clients', page, limit]
      - queryFn: platformApi.listPlatformClients(page, limit)
      - Table columns: Name, Type, Tenant (new), Created
      - Tenant column with Badge showing tenant name
      - Tenant filter dropdown (same as users)
      - Pagination matching existing pattern
      - Each row links to /admin/clients/:id

3. ADD tests:
   File: apps/bastion-ui/src/tests/unit/pages/users-list-platform.test.tsx
   - Test tabs are visible when isPlatformAdmin is true
   - Test tabs are hidden when isPlatformAdmin is false
   - Test "Current Tenant" tab shows tenant-scoped users
   - Test "All Tenants" tab shows users from all tenants
   - Test "All Tenants" tab shows Tenant column with badges
   - Test tenant filter dropdown filters the list
   - Test defaulting to "Current Tenant" tab

   File: apps/bastion-ui/src/tests/unit/pages/clients-list-platform.test.tsx
   - Test tabs visible/hidden based on isPlatformAdmin
   - Test "All Tenants" tab shows clients with tenant info
   - Test tenant filter works for clients

   Update MSW handlers:
   - Add handler for GET /api/v1/admin/platform/users:
     Return { data: [
       { id: 'u1', email: 'admin@acme.test', displayName: 'Admin', status: 'active',
         tenantId: 'tenant-1', tenantName: 'Acme Corp', tenantSlug: 'acme-corp',
         createdAt: '2026-01-01', updatedAt: '2026-01-01' },
       { id: 'u2', email: 'user@other.test', displayName: 'Other User', status: 'active',
         tenantId: 'tenant-2', tenantName: 'Other Org', tenantSlug: 'other-org',
         createdAt: '2026-01-15', updatedAt: '2026-01-15' },
     ], pagination: { page: 1, limit: 20, total: 2, totalPages: 1 } }
   - Add handler for GET /api/v1/admin/platform/clients:
     Return { data: [
       { id: 'c1', name: 'Web App', type: 'spa', tenantId: 'tenant-1',
         tenantName: 'Acme Corp', tenantSlug: 'acme-corp', createdAt: '2026-01-01' },
       { id: 'c2', name: 'Mobile App', type: 'mobile', tenantId: 'tenant-2',
         tenantName: 'Other Org', tenantSlug: 'other-org', createdAt: '2026-02-01' },
     ], pagination: { page: 1, limit: 20, total: 2, totalPages: 1 } }

CONSTRAINTS:
- Tabs only appear for platform admins — non-platform admins see exactly the existing view
- "Current Tenant" tab is the default — cross-tenant view is opt-in
- Cross-tenant queries only fire when the "All Tenants" tab is active (enabled flag)
- Tenant filter is client-side filtering of already-fetched data (keep it simple)
- Row click navigates to the same detail page regardless of tab
- Keep each file under 300 lines — extract tab content into sub-components if needed
- Follow existing DataTable and pagination patterns

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

DONE WHEN:
- Platform admins see tabs on users list and clients list pages
- "All Tenants" tab shows users/clients from all tenants with tenant badges
- Tenant filter dropdown filters the cross-tenant list
- Non-platform admins see unchanged list pages
- All existing tests still pass
```

---

### Step 5: UI — Promote/Demote Platform Admin Button

**Goal:** Add "Promote to Platform Admin" and "Demote from Platform Admin" actions on the user detail page, visible only to platform admins with proper confirmation dialogs.

**Why:** Step 1 added the backend endpoints. Now the admin UI needs buttons to invoke them. The `isPlatformAdmin` field in the user detail response (added in Step 1) determines which button to show.

```
Read AGENTS.md fully. You are the UI Agent adding promote/demote platform admin controls to the user detail page in @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/admin/users/user-detail.tsx — user detail page with tabs, edit form, role management
- apps/bastion-ui/src/services/users-api.ts — users API service
- apps/bastion-ui/src/hooks/use-permissions.ts — usePermissions hook with canManageTenants
- apps/bastion-ui/src/components/shared/require-permission.tsx — RequirePermission wrapper
- apps/bastion-ui/src/components/shared/confirm-dialog.tsx — ConfirmDialog component
- apps/bastion-ui/src/components/ui/badge.tsx — Badge component
- apps/bastion-ui/src/components/ui/button.tsx — Button with variants (default, destructive)

BUILD:

1. MODIFY apps/bastion-ui/src/services/users-api.ts:
   Add two new methods to the usersApi object:

   /** Promote a user to platform admin. */
   promoteToPlatformAdmin(userId: string): Promise<SingleItemResponse<User>> {
     return apiClient.post<SingleItemResponse<User>>(
       `/api/v1/admin/users/${userId}/promote-platform-admin`,
       {},
     );
   },

   /** Demote a user from platform admin. */
   demotePlatformAdmin(userId: string): Promise<SingleItemResponse<User>> {
     return apiClient.post<SingleItemResponse<User>>(
       `/api/v1/admin/users/${userId}/demote-platform-admin`,
       {},
     );
   },

2. MODIFY apps/bastion-ui/src/pages/admin/users/user-detail.tsx:
   - Import RequirePermission from '@/components/shared/require-permission'
   - Import Crown from 'lucide-react' (for platform admin icon)
   - Import usePermissions from '@/hooks/use-permissions'

   a. Read isPlatformAdmin from the user detail query response (user.isPlatformAdmin)

   b. Add a "Platform Admin Status" section after the user info header, wrapped in:
      <RequirePermission permission="canManageTenants">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Crown className="size-4" />
              Platform Admin Status
            </CardTitle>
          </CardHeader>
          <CardContent>
            {user.isPlatformAdmin ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Badge variant="default" className="bg-amber-500">Platform Admin</Badge>
                  <span className="text-sm text-muted-foreground">
                    This user has platform-wide administrative access.
                  </span>
                </div>
                <ConfirmDialog
                  title="Demote Platform Admin"
                  description="This will revoke platform-wide admin access and terminate all active sessions for this user. They will need to sign in again."
                  confirmText="Demote"
                  variant="destructive"
                  onConfirm={() => demoteMutation.mutate(user.id)}
                  isLoading={demoteMutation.isPending}
                >
                  <Button variant="destructive" size="sm">
                    Demote from Platform Admin
                  </Button>
                </ConfirmDialog>
              </div>
            ) : (
              <div className="space-y-3">
                <span className="text-sm text-muted-foreground">
                  This user does not have platform admin access.
                </span>
                <ConfirmDialog
                  title="Promote to Platform Admin"
                  description="This will grant platform-wide admin access, allowing this user to manage all tenants, view all users and clients, and promote/demote other admins."
                  confirmText="Promote"
                  onConfirm={() => promoteMutation.mutate(user.id)}
                  isLoading={promoteMutation.isPending}
                >
                  <Button variant="default" size="sm">
                    Promote to Platform Admin
                  </Button>
                </ConfirmDialog>
              </div>
            )}
          </CardContent>
        </Card>
      </RequirePermission>

   c. Add mutations:
      const promoteMutation = useMutation({
        mutationFn: (userId: string) => usersApi.promoteToPlatformAdmin(userId),
        onSuccess: () => {
          toast.success('User promoted to platform admin');
          queryClient.invalidateQueries({ queryKey: ['users', id] });
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to promote user'),
      });

      const demoteMutation = useMutation({
        mutationFn: (userId: string) => usersApi.demotePlatformAdmin(userId),
        onSuccess: () => {
          toast.success('User demoted from platform admin');
          queryClient.invalidateQueries({ queryKey: ['users', id] });
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to demote user'),
      });

   d. Prevent showing promote/demote for the current user (self):
      const { userId: currentUserId } = usePermissions();
      If user.id === currentUserId, show a disabled state or text "You cannot change your own platform admin status"

3. ADD tests:
   File: apps/bastion-ui/src/tests/unit/pages/user-detail-platform-admin.test.tsx
   - Test "Platform Admin Status" section appears when canManageTenants is true
   - Test "Platform Admin Status" section is hidden for non-platform admins
   - Test "Promote to Platform Admin" button shown when user is not platform admin
   - Test "Demote from Platform Admin" button shown when user is platform admin
   - Test promote mutation calls correct API endpoint
   - Test demote mutation calls correct API endpoint
   - Test self-promotion/demotion is disabled
   - Test confirmation dialog appears before promote/demote

   Update MSW handlers:
   - Add handler for POST /api/v1/admin/users/:id/promote-platform-admin:
     Return { data: { ...mockUser, isPlatformAdmin: true } }
   - Add handler for POST /api/v1/admin/users/:id/demote-platform-admin:
     Return { data: { ...mockUser, isPlatformAdmin: false } }

CONSTRAINTS:
- Platform admin section ONLY visible when current user has canManageTenants permission
- Use existing ConfirmDialog component — do not create custom confirmation
- Demote button uses destructive variant
- Demote confirmation must warn about session revocation
- Current user cannot promote/demote themselves
- Invalidate user query cache on success to refresh the UI state
- Follow existing mutation patterns in user-detail.tsx
- Keep user-detail.tsx under 300 lines — extract platform admin section into sub-component if needed

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck
pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui test

DONE WHEN:
- Platform admins see promote/demote buttons on user detail page
- Confirmation dialog shown before action
- Promote writes FGA tuple via API
- Demote deletes FGA tuple via API
- Self-promotion/demotion is prevented
- Non-platform admins see no platform admin section
- All existing tests still pass
```

---

### Step 6: Backend — Revoke Sessions on Demote

**Goal:** When demoting a platform admin, automatically revoke all their active sessions and refresh tokens, forcing a re-login to ensure their reduced permissions take effect immediately.

**Why:** After demotion, the user's existing JWT may still contain platform admin claims until it expires. Revoking all sessions forces the user to re-authenticate and receive a new token without platform admin privileges. This is a security requirement: permission changes must take effect immediately.

```
Read AGENTS.md fully. You are the Security Agent adding session revocation on platform admin demotion.

CONTEXT:
When a platform admin is demoted (Step 1: demotePlatformAdmin in admin-service.ts), their
existing sessions and refresh tokens remain valid. A user with a valid access token could
continue performing platform admin actions until the token expires (up to 15 minutes).
Revoking all sessions and refresh tokens forces immediate re-authentication.

REFERENCE FILES (read these first):
- apps/auth-server/src/services/admin-service.ts — demotePlatformAdmin implementation (from Step 1)
- packages/auth-db/src/queries/session-queries.ts — deleteAllSessionsByUser(db, userId)
- packages/auth-db/src/queries/refresh-token-queries.ts — revokeAllTokensByUser(db, userId, reason)
- packages/auth-db/src/queries/index.ts — all exported query functions

BUILD:

1. MODIFY demotePlatformAdminOp in apps/auth-server/src/services/admin-service.ts:
   After successfully deleting the OpenFGA tuple (Step 1's step d), add:

   a. Call deleteAllSessionsByUser(db, targetUserId) to revoke all active sessions
      - Import from @bastion/auth-db
      - Log: logger.info({ targetUserId, actorId }, 'Revoked all sessions after platform admin demotion')

   b. Call revokeAllTokensByUser(db, targetUserId, 'admin') to revoke all refresh tokens
      - The 'admin' reason is already a valid enum value in the revokeAllTokensByUser function
      - Log: logger.info({ targetUserId, actorId, revokedCount }, 'Revoked all refresh tokens after platform admin demotion')

   c. Update the audit log entry to include session/token revocation info:
      insertAuditLog with action 'admin.user.demoted_platform_admin',
      context: { targetUserId, actorId, sessionsRevoked: deletedSessions, tokensRevoked: revokedTokens }

   d. The full demotePlatformAdminOp flow should be:
      1. Verify user exists
      2. Verify user is platform admin
      3. Prevent self-demotion
      4. Delete OpenFGA tuple
      5. Revoke all sessions
      6. Revoke all refresh tokens
      7. Write audit log
      8. Return sanitized user

   e. If session/token revocation fails, log a warning but do NOT roll back the demotion.
      The FGA tuple deletion is the critical operation. Wrap revocation in try/catch:
      try {
        const sessionsRevoked = await deleteAllSessionsByUser(db, targetUserId);
        const tokensRevoked = await revokeAllTokensByUser(db, targetUserId, 'admin');
        logger.info({ targetUserId, sessionsRevoked, tokensRevoked }, 'Sessions and tokens revoked');
      } catch (err) {
        logger.warn({ targetUserId, err }, 'Failed to revoke sessions/tokens after demotion');
      }

2. ADD/UPDATE tests:
   File: apps/auth-server/tests/unit/services/admin-service-demote-sessions.test.ts
   - Test demotePlatformAdmin calls deleteAllSessionsByUser with correct userId
   - Test demotePlatformAdmin calls revokeAllTokensByUser with correct userId and 'admin' reason
   - Test demotePlatformAdmin continues even if session revocation fails
   - Test demotePlatformAdmin audit log includes sessionsRevoked and tokensRevoked counts
   - Test session/token revocation happens AFTER FGA tuple deletion
   - Test session/token revocation failure does not prevent demotion from succeeding

   Update existing demote tests (from Step 1) if they mock the db:
   - Ensure deleteAllSessionsByUser and revokeAllTokensByUser are mocked
   - Verify they are called as part of the demote flow

CONSTRAINTS:
- Session revocation is best-effort: demotion succeeds even if revocation fails
- The FGA tuple deletion MUST happen before session revocation (correct order matters)
- Use 'admin' as the revoke reason (matches existing enum in revokeAllTokensByUser)
- Do NOT revoke sessions on promote — only on demote
- Log the number of revoked sessions and tokens (security-relevant event)
- Never log actual token values or session contents
- Follow existing error handling patterns in admin-service.ts

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm typecheck

DONE WHEN:
- Demoting a platform admin also revokes all their sessions and refresh tokens
- Revocation failure does not prevent demotion
- Audit log includes revocation counts
- All existing tests still pass
- New tests cover the session revocation flow
```

---

### Step 7: Test Regression Fix + Polish

**Goal:** Ensure all tests pass across the entire monorepo after Steps 1-6, fix any test failures, update MSW handlers for all new endpoints, and verify coverage.

**Why:** Steps 1-6 modified core files (admin-service.ts, admin.ts, dashboard.tsx, users-list.tsx, clients-list.tsx, user-detail.tsx, users-api.ts) that have existing tests. These modifications may have broken test expectations. MSW handlers need to cover all new endpoints.

```
Read AGENTS.md fully. You are the Test Agent ensuring quality across all packages and apps after platform admin changes.

1. RUN THE FULL TEST SUITE to identify failures:
   pnpm test
   pnpm typecheck
   pnpm lint

2. For EACH failing test, read the test file AND the source file it tests.
   Understand what changed in Steps 1-6 and update the test accordingly:

   Common breakages to look for:
   a. admin-service tests — new methods added to interface (mock may be incomplete)
   b. admin route tests — new routes registered (route count assertions may fail)
   c. dashboard tests — new platform overview section (snapshot or assertion changes)
   d. users-list tests — now has tabs for platform admins
   e. clients-list tests — now has tabs for platform admins
   f. user-detail tests — new platform admin section
   g. users-api tests — new promote/demote methods

3. Verify ALL MSW handlers exist for new endpoints:
   File: apps/bastion-ui/src/tests/mocks/handlers.ts
   Ensure handlers for:
   - GET /api/v1/admin/platform/stats
   - GET /api/v1/admin/platform/users
   - GET /api/v1/admin/platform/clients
   - POST /api/v1/admin/users/:id/promote-platform-admin
   - POST /api/v1/admin/users/:id/demote-platform-admin

4. Verify existing user detail mock includes isPlatformAdmin field:
   The GET /api/v1/admin/users/:id handler should include isPlatformAdmin: false (or true)
   in the returned data

5. RUN COVERAGE:
   pnpm --filter @bastion/auth-server test:coverage
   pnpm --filter @bastion/bastion-ui test:coverage
   pnpm --filter @bastion/auth-db test:coverage
   Coverage must meet project thresholds (95% statements minimum).
   If below threshold, add tests for new code from Steps 1-6.

6. VERIFY no TypeScript errors across entire monorepo:
   pnpm typecheck
   - AdminService interface changes must be reflected in all mocks
   - New query function types must match usage in admin-service.ts
   - Platform API types must be consistent between frontend and backend

7. VERIFY lint passes:
   pnpm lint
   - Check for unused imports from refactored files
   - Verify import order follows project convention

VALIDATION:
pnpm test && pnpm typecheck && pnpm lint

Fix ALL issues until EVERY command passes with zero errors.

DONE WHEN:
- All existing tests pass
- All new tests from Steps 1-6 pass
- Coverage meets project thresholds
- Zero TypeScript errors across entire monorepo
- Zero lint warnings/errors
- All apps build successfully (pnpm build)
```

---

## Section 2: Browser Tests

> All tests require: auth-server (:3000), bastion-ui (:5173) running.
> Docker infrastructure must be up (Postgres, Valkey, OpenFGA).
> The runner script auto-starts services and kills any processes on used ports before test steps.

---

### Step 8: Test — Platform Admin Login + Dashboard

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Sign in as the seeded admin user and verify the platform dashboard shows the Platform Overview section.

PRECONDITION: Auth-server running on :3000, bastion-ui running on :5173, Docker infrastructure up.
The dev seed (packages/auth-db/src/seeds/dev-seed.ts) creates admin@acme.test with password AdminPass123!
and sets up a platform admin OpenFGA tuple. If these credentials don't work, try signing up
as a new user — the first user in a fresh system may get auto-promoted to platform admin.

STEPS:
1. Navigate to http://localhost:5173/sign-in
   - Enter email: admin@acme.test
   - Enter password: AdminPass123!
   - Click Sign In
   → VERIFY: Redirected to /admin/dashboard after sign-in (no error messages)
   → If sign-in fails, try sign-up instead and note the credentials used

2. Check the dashboard layout:
   → VERIFY: "Platform Overview" section visible at the top of the dashboard
   → VERIFY: Platform Overview shows stat cards:
     - Total Users (number >= 1)
     - Total Clients (number >= 0)
     - Total Roles (number >= 0)
     - Active Sessions (number >= 1)
     - Total Tenants (number >= 1)
   → VERIFY: "Current Tenant" section visible below Platform Overview with per-tenant stats

3. Check the topbar:
   → VERIFY: "Platform Admin" badge visible (amber colored badge with crown icon)
   → VERIFY: Tenant switcher shows a tenant name (e.g., "Acme Corp")

4. Check the sidebar:
   → VERIFY: Navigation items visible: Dashboard, Users, Clients, Roles, Sessions, Settings
   → VERIFY: "Tenants" nav item visible under a "Platform" section separator
   → VERIFY: Getting Started link visible

5. Verify platform overview links:
   → VERIFY: "View all users" link present in Platform Overview section
   → VERIFY: "View all clients" link present in Platform Overview section

IF ANY STEP FAILS:
1. Take a screenshot
2. Check auth-server logs: read /tmp/auth-server.log (last 50 lines)
3. Check browser console for errors (use list_console_messages)
4. Read relevant source files to identify the issue
5. Fix the code
6. Run: pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
7. Restart services if backend changed
8. Re-test

DONE WHEN: Platform admin dashboard shows Platform Overview with aggregated stats, platform admin badge, and Tenants in sidebar.
```

---

### Step 9: Test — Cross-Tenant User List

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Navigate to the users list and verify the "All Tenants" tab shows users across all tenants.

PRECONDITION: Signed in as platform admin (from Step 8). At least one tenant with users exists.

STEPS:
1. Navigate to http://localhost:5173/admin/users
   → VERIFY: Users list page loads without errors
   → VERIFY: Two tabs visible at the top: "Current Tenant" and "All Tenants"
   → VERIFY: "Current Tenant" tab is selected by default

2. Check "Current Tenant" tab:
   → VERIFY: Shows users for the current tenant only
   → VERIFY: Standard columns visible (Name, Email, Status, Created, etc.)
   → VERIFY: Pagination works if multiple users exist

3. Click "All Tenants" tab:
   → VERIFY: Tab switches, data reloads
   → VERIFY: Table now includes a "Tenant" column
   → VERIFY: Tenant column shows tenant names as badges
   → VERIFY: Users from multiple tenants are visible (if multiple tenants exist)
   → VERIFY: Each user row still links to the user detail page

4. Test tenant filter:
   → VERIFY: A tenant filter dropdown is visible above the table
   → VERIFY: Dropdown lists available tenants
   → If multiple tenants exist, select one:
   → VERIFY: Table filters to show only users from that tenant
   → Select "All Tenants" in the filter:
   → VERIFY: Table shows all users again

5. Test pagination on "All Tenants" tab:
   → VERIFY: Pagination controls visible (if enough data)
   → If pagination exists, click next page:
   → VERIFY: Data loads correctly

6. Switch back to "Current Tenant" tab:
   → VERIFY: Shows only current tenant users again
   → VERIFY: Tenant column is no longer visible

IF ANY STEP FAILS:
1. Take screenshot, check console for errors
2. Check if /api/v1/admin/platform/users returns data (network tab)
3. Fix code, validate, restart if needed, re-test

DONE WHEN: "All Tenants" tab shows cross-tenant users with tenant badges, filter works, pagination works, tab switching works.
```

---

### Step 10: Test — Cross-Tenant Client List

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Navigate to the clients list and verify the "All Tenants" tab shows clients across all tenants.

PRECONDITION: Signed in as platform admin (from Step 8). At least one tenant with clients exists.

STEPS:
1. Navigate to http://localhost:5173/admin/clients
   → VERIFY: Clients list page loads without errors
   → VERIFY: Two tabs visible: "Current Tenant" and "All Tenants"
   → VERIFY: "Current Tenant" tab selected by default

2. Check "Current Tenant" tab:
   → VERIFY: Shows clients for current tenant only
   → VERIFY: Standard columns visible (Name, Type, Created, etc.)

3. Click "All Tenants" tab:
   → VERIFY: Tab switches, data reloads
   → VERIFY: Table includes a "Tenant" column with tenant name badges
   → VERIFY: Clients from multiple tenants visible (if multiple tenants exist)
   → VERIFY: Each client row links to client detail page

4. Test tenant filter:
   → VERIFY: Tenant filter dropdown visible
   → VERIFY: Filtering by specific tenant works

5. Switch back to "Current Tenant" tab:
   → VERIFY: Shows only current tenant clients
   → VERIFY: No Tenant column

IF ANY STEP FAILS:
1. Take screenshot, check network requests for /api/v1/admin/platform/clients
2. Fix code, validate, re-test

DONE WHEN: "All Tenants" tab shows cross-tenant clients with tenant badges, filter works, tab switching works.
```

---

### Step 11: Test — Create Tenant + Verify

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create a new tenant and verify it appears in listings, detail page, and tenant switcher.

PRECONDITION: Signed in as platform admin (from Step 8).

STEPS:
1. Navigate to http://localhost:5173/admin/tenants
   → VERIFY: Tenants list page loads
   → VERIFY: At least one tenant visible (Acme Corp from seed)

2. Click "Create Tenant" button
   → VERIFY: Tenant creation form appears

3. Fill in the form:
   - Name: "PA Test Org"
   - Slug: "pa-test-org"
   - Plan: "pro"
   Click submit
   → VERIFY: Success toast ("Tenant created" or similar)
   → VERIFY: Redirected to tenant detail or tenant list

4. If redirected to detail page:
   → VERIFY: Name shows "PA Test Org"
   → VERIFY: Slug shows "pa-test-org"
   → VERIFY: Plan badge shows "pro"
   If redirected to list, click on "PA Test Org":
   → VERIFY: Same checks as above

5. Navigate back to tenants list (/admin/tenants):
   → VERIFY: "PA Test Org" appears in the list

6. Open the tenant switcher in the topbar:
   → VERIFY: "PA Test Org" appears as an option in the switcher
   Click "PA Test Org" to switch
   → VERIFY: Toast "Switched to PA Test Org" appears
   → VERIFY: Dashboard refreshes and shows data for the new tenant

7. Check dashboard after switch:
   → VERIFY: Current Tenant section shows stats for "PA Test Org"
   → VERIFY: Stats may show 0 users, 0 clients (empty new tenant)

IF ANY STEP FAILS:
1. Take screenshot, check logs, check console errors
2. Check if tenant creation API returned success
3. Fix code, validate, restart if needed, re-test

DONE WHEN: Create tenant → appears in list → detail page shows data → tenant switcher includes it → switching updates dashboard.
```

---

### Step 12: Test — Promote User to Platform Admin

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create a user in the new tenant, promote them to platform admin, sign out, sign in as the promoted user, and verify full platform admin access.

PRECONDITION: Signed in as platform admin. "PA Test Org" tenant exists from Step 11 and is the current tenant.

STEPS:
1. Ensure current tenant is "PA Test Org" (check tenant switcher):
   If not, switch to "PA Test Org" via the tenant switcher

2. Navigate to http://localhost:5173/admin/users
   Click "Create User"
   Fill in:
   - Email: pa-user@test.dev
   - Password: PlatformTest123!
   - Display Name: PA User
   Click submit
   → VERIFY: User created successfully
   → VERIFY: "PA User" appears in the users list

3. Click on "PA User" to open user detail:
   → VERIFY: User detail page loads
   → VERIFY: "Platform Admin Status" section visible
   → VERIFY: Shows "This user does not have platform admin access"
   → VERIFY: "Promote to Platform Admin" button visible

4. Click "Promote to Platform Admin":
   → VERIFY: Confirmation dialog appears
   → VERIFY: Dialog explains the consequences of promotion
   Click "Promote" in the dialog
   → VERIFY: Success toast "User promoted to platform admin"
   → VERIFY: Section now shows "Platform Admin" badge (amber)
   → VERIFY: "Demote from Platform Admin" button now visible (destructive variant)

5. Sign out from the current session:
   Click user menu → Sign Out
   → VERIFY: Redirected to /sign-in

6. Sign in as the promoted user:
   - Email: pa-user@test.dev
   - Password: PlatformTest123!
   Click Sign In
   → VERIFY: Redirected to /admin/dashboard

7. Verify platform admin access:
   → VERIFY: "Platform Admin" badge visible in the topbar
   → VERIFY: "Platform Overview" section visible on dashboard with aggregated stats
   → VERIFY: "Tenants" nav item visible in sidebar under "Platform" section

8. Verify cross-tenant views:
   Navigate to /admin/users:
   → VERIFY: "All Tenants" tab visible
   Click "All Tenants" tab:
   → VERIFY: Users from multiple tenants visible

9. Navigate to /admin/tenants:
   → VERIFY: Tenants list loads (permission granted)
   → VERIFY: Can see all tenants

IF ANY STEP FAILS:
1. Take screenshot
2. Check if promote API call succeeded (network tab)
3. Check OpenFGA tuple was written (check auth-server logs)
4. If sign-in fails for promoted user, check credentials
5. Fix code, validate, restart if needed, re-test

DONE WHEN: Create user → promote to platform admin → sign in as promoted user → full platform admin dashboard, sidebar, cross-tenant views work.
```

---

### Step 13: Test — Full CRUD Cycle

```
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create a tenant, switch to it, create user/client/role within it, verify all appear in cross-tenant views, then delete everything and verify removal.

PRECONDITION: Signed in as a platform admin.

STEPS:
1. CREATE TENANT:
   Navigate to /admin/tenants → Click "Create Tenant"
   Fill: Name "CRUD Org", Slug "crud-org", Plan "starter"
   Submit
   → VERIFY: Tenant created successfully

2. SWITCH TO NEW TENANT:
   Open tenant switcher → click "CRUD Org"
   → VERIFY: Switched to "CRUD Org"
   → VERIFY: Dashboard shows data for "CRUD Org"

3. CREATE USER IN CRUD ORG:
   Navigate to /admin/users → Click "Create User"
   Fill: Email "crud-user@test.dev", Password "CrudUser123!", Display Name "CRUD User"
   Submit
   → VERIFY: User created, appears in users list

4. CREATE CLIENT IN CRUD ORG:
   Navigate to /admin/clients → Click "Create Client"
   Fill: Name "CRUD App", Type "spa", Redirect URI "http://localhost:3000/callback"
   Submit
   → VERIFY: Client created, appears in clients list

5. CREATE ROLE IN CRUD ORG:
   Navigate to /admin/roles → Click "Create Role"
   Fill: Name "crud-viewer", Display Name "CRUD Viewer", Description "Test role for CRUD cycle"
   Submit
   → VERIFY: Role created, appears in roles list

6. ASSIGN ROLE TO USER:
   Navigate to /admin/users → Click on "CRUD User"
   Go to roles tab → Assign "CRUD Viewer" role
   → VERIFY: Role assigned successfully

7. VERIFY IN CROSS-TENANT VIEWS:
   Navigate to /admin/users → Click "All Tenants" tab
   → VERIFY: "CRUD User" visible with "CRUD Org" tenant badge
   Navigate to /admin/clients → Click "All Tenants" tab
   → VERIFY: "CRUD App" visible with "CRUD Org" tenant badge

8. DELETE IN REVERSE ORDER:
   a. Remove role from user:
      Navigate to /admin/users → Click "CRUD User" → Roles tab → Remove "CRUD Viewer"
      → VERIFY: Role removed

   b. Delete role:
      Navigate to /admin/roles → Click "CRUD Viewer" → Delete → Confirm
      → VERIFY: Role deleted, removed from list

   c. Delete client:
      Navigate to /admin/clients → Click "CRUD App" → Delete → Confirm
      → VERIFY: Client deleted, removed from list

   d. Delete user:
      Navigate to /admin/users → Click "CRUD User" → Delete → Confirm
      → VERIFY: User deleted, removed from list

   e. Switch to a different tenant (original tenant):
      Open tenant switcher → switch away from "CRUD Org"

   f. Delete tenant:
      Navigate to /admin/tenants → Click "CRUD Org" → Delete → Confirm
      → VERIFY: Tenant deleted, removed from list

9. VERIFY REMOVAL FROM CROSS-TENANT VIEWS:
   Navigate to /admin/users → Click "All Tenants" tab
   → VERIFY: "CRUD User" no longer in list
   Navigate to /admin/clients → Click "All Tenants" tab
   → VERIFY: "CRUD App" no longer in list

IF ANY STEP FAILS:
1. Take screenshot and note which step failed
2. Check browser console and network requests
3. Check auth-server logs
4. Fix code, validate, restart, re-test from the failed step

DONE WHEN: Full create→verify→delete cycle completes. All resources created appear in cross-tenant views, and all deletions are properly reflected in both per-tenant and cross-tenant views.
```

---

## Appendix: Running This PromptBook

```bash
# Start infrastructure (Docker: Postgres, Valkey, OpenFGA)
docker compose -f docker/docker-compose.yml up -d

# Run all steps (build first, then tests)
./scripts/run-promptbook-platform-admin.sh

# Run only build prompts (Steps 1-7)
./scripts/run-promptbook-platform-admin.sh --build-only

# Run only test prompts (Steps 8-13) — services auto-started
./scripts/run-promptbook-platform-admin.sh --tests-only

# Run a single step
./scripts/run-promptbook-platform-admin.sh --step 3

# Check current status
./scripts/run-promptbook-platform-admin.sh --status

# Reset and start fresh
./scripts/run-promptbook-platform-admin.sh --reset

# Retry failed steps
./scripts/run-promptbook-platform-admin.sh --retry
```

## Appendix: Dependency Graph

```
Step 1 (Backend: Promote/Demote Platform Admin)
  ├── Step 2 (Backend: Cross-Tenant Platform Endpoints)
  │    └── Step 3 (UI: Platform Dashboard Upgrade)
  │         └── Step 4 (UI: Cross-Tenant User & Client Lists)
  └── Step 5 (UI: Promote/Demote Platform Admin Button)
       └── Step 6 (Backend: Revoke Sessions on Demote)
            └── Step 7 (Test Regression Fix + Polish)
                 ├── Step 8 (Test: Platform Admin Login + Dashboard)
                 │    ├── Step 9 (Test: Cross-Tenant User List)
                 │    ├── Step 10 (Test: Cross-Tenant Client List)
                 │    └── Step 11 (Test: Create Tenant + Verify)
                 │         └── Step 12 (Test: Promote User to Platform Admin)
                 └── Step 13 (Test: Full CRUD Cycle)
```

## Appendix: Files Modified Summary

### New Files
- `packages/auth-db/src/queries/platform-queries.ts`
- `apps/bastion-ui/src/services/platform-api.ts`
- `apps/auth-server/tests/unit/routes/admin-platform-admin.test.ts`
- `apps/auth-server/tests/unit/routes/admin-platform-endpoints.test.ts`
- `apps/auth-server/tests/unit/services/admin-service-platform-admin.test.ts`
- `apps/auth-server/tests/unit/services/admin-service-platform.test.ts`
- `apps/auth-server/tests/unit/services/admin-service-demote-sessions.test.ts`
- `packages/auth-db/tests/unit/queries/platform-queries.test.ts`
- `apps/bastion-ui/src/tests/unit/pages/dashboard-platform.test.tsx`
- `apps/bastion-ui/src/tests/unit/pages/users-list-platform.test.tsx`
- `apps/bastion-ui/src/tests/unit/pages/clients-list-platform.test.tsx`
- `apps/bastion-ui/src/tests/unit/pages/user-detail-platform-admin.test.tsx`

### Modified Files
- `apps/auth-server/src/services/admin-service.ts` (add checkIsPlatformAdmin, promoteToPlatformAdmin, demotePlatformAdmin, getPlatformStats, listPlatformUsers, listPlatformClients + session revocation on demote)
- `apps/auth-server/src/routes/admin.ts` (add promote/demote routes + platform endpoints + isPlatformAdmin enrichment on user detail)
- `packages/auth-db/src/queries/index.ts` (export new platform queries)
- `apps/bastion-ui/src/pages/admin/dashboard.tsx` (add Platform Overview section)
- `apps/bastion-ui/src/pages/admin/users/users-list.tsx` (add All Tenants tab + tenant filter)
- `apps/bastion-ui/src/pages/admin/clients/clients-list.tsx` (add All Tenants tab + tenant filter)
- `apps/bastion-ui/src/pages/admin/users/user-detail.tsx` (add promote/demote platform admin section)
- `apps/bastion-ui/src/services/users-api.ts` (add promoteToPlatformAdmin, demotePlatformAdmin methods)
- `apps/bastion-ui/src/tests/mocks/handlers.ts` (add MSW handlers for all new endpoints)

---

_End of PromptBook-PlatformAdmin.md — Execute in order. Each step builds on the previous._

#!/usr/bin/env bash
set -uo pipefail

# ============================================================================
# Bastion Multi-Tenant PromptBook Runner
#
# Upgrades bastion-ui from single-tenant admin tool to multi-tenant admin panel.
# Adds backend endpoints, tenant context store, switcher UI, permission system,
# onboarding wizard, and cross-app integration with sample-app.
#
# Features:
#   - Persistent state: tracks done/running/failed/pending per step
#   - Resumable: re-run the script and it skips completed steps
#   - Interrupted steps: detects and continues from where Claude left off
#   - Process cleanup: SIGINT/SIGTERM kills child Claude processes
#   - Live feedback: real-time Claude output streamed to terminal + log file
#   - Dashboard: shows step statuses on start and after each step
#   - Auto service startup: kills used ports and starts services before browser tests
#
# Usage:
#   ./scripts/run-promptbook-multitenant.sh              # Run all steps
#   ./scripts/run-promptbook-multitenant.sh --build-only # Build steps only (1-8)
#   ./scripts/run-promptbook-multitenant.sh --tests-only # Test steps only (9-13)
#   ./scripts/run-promptbook-multitenant.sh --step 3     # Single step
#   ./scripts/run-promptbook-multitenant.sh --reset      # Wipe state
#   ./scripts/run-promptbook-multitenant.sh --status     # Show status
#   ./scripts/run-promptbook-multitenant.sh --retry      # Retry failed
# ============================================================================

BASTION_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STATE_FILE="$BASTION_DIR/.promptbook-multitenant-state.json"
LOG_DIR="$BASTION_DIR/logs/promptbook-multitenant"
PID_FILE="$BASTION_DIR/.promptbook-multitenant-pids"

mkdir -p "$LOG_DIR"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
DIM='\033[2m'
BOLD='\033[1m'
NC='\033[0m'

log()     { echo -e "${BLUE}[$(date +%H:%M:%S)]${NC} $1"; }
success() { echo -e "${GREEN}[$(date +%H:%M:%S)] ✓${NC} $1"; }
warn()    { echo -e "${YELLOW}[$(date +%H:%M:%S)] ⚠${NC} $1"; }
fail()    { echo -e "${RED}[$(date +%H:%M:%S)] ✗${NC} $1"; }

# ============================================================================
# State Management (using python3 for reliable JSON)
# ============================================================================

init_state() {
  if [[ ! -f "$STATE_FILE" ]]; then
    echo '{}' > "$STATE_FILE"
  fi
}

get_step_status() {
  python3 -c "
import json
with open('${STATE_FILE}') as f:
    state = json.load(f)
print(state.get('${1}', {}).get('status', 'pending'))
"
}

get_step_field() {
  python3 -c "
import json
with open('${STATE_FILE}') as f:
    state = json.load(f)
print(state.get('${1}', {}).get('${2}', ''))
"
}

# Atomic state write: write to temp file then mv (atomic on same filesystem)
set_step_status() {
  local step="$1"
  local status="$2"
  local pid_val="${3:-}"
  python3 << PYEOF
import json, datetime, os, tempfile

with open('${STATE_FILE}') as f:
    state = json.load(f)

if '${step}' not in state:
    state['${step}'] = {}

state['${step}']['status'] = '${status}'
state['${step}']['updated_at'] = datetime.datetime.now().isoformat()

if '${status}' == 'running':
    state['${step}']['started_at'] = datetime.datetime.now().isoformat()
elif '${status}' == 'done':
    state['${step}']['finished_at'] = datetime.datetime.now().isoformat()
elif '${status}' == 'failed':
    state['${step}']['failed_at'] = datetime.datetime.now().isoformat()

pid_val = '${pid_val}'
if pid_val:
    state['${step}']['pid'] = pid_val

# Atomic write
dir_name = os.path.dirname('${STATE_FILE}')
fd, tmp = tempfile.mkstemp(dir=dir_name, suffix='.tmp')
with os.fdopen(fd, 'w') as f:
    json.dump(state, f, indent=2)
os.replace(tmp, '${STATE_FILE}')
PYEOF
}

# ============================================================================
# Step registry
# ============================================================================

ALL_STEPS=(
  "mt-step-01-backend-me"
  "mt-step-02-tenant-store"
  "mt-step-03-tenant-switcher"
  "mt-step-04-tenant-pages"
  "mt-step-05-permissions"
  "mt-step-06-onboarding"
  "mt-step-07-sample-app"
  "mt-step-08-regression-polish"
  "mt-step-09-test-login-tenant"
  "mt-step-10-test-tenant-mgmt"
  "mt-step-11-test-client-guide"
  "mt-step-12-test-sample-app"
  "mt-step-13-test-permissions"
)

BUILD_STEPS=(
  "mt-step-01-backend-me"
  "mt-step-02-tenant-store"
  "mt-step-03-tenant-switcher"
  "mt-step-04-tenant-pages"
  "mt-step-05-permissions"
  "mt-step-06-onboarding"
  "mt-step-07-sample-app"
  "mt-step-08-regression-polish"
)

TEST_STEPS=(
  "mt-step-09-test-login-tenant"
  "mt-step-10-test-tenant-mgmt"
  "mt-step-11-test-client-guide"
  "mt-step-12-test-sample-app"
  "mt-step-13-test-permissions"
)

declare -A STEP_NAMES=(
  ["mt-step-01-backend-me"]="Step 1: Backend — Me Endpoints + Tenant Update"
  ["mt-step-02-tenant-store"]="Step 2: Tenant Context Store + Dynamic API Client"
  ["mt-step-03-tenant-switcher"]="Step 3: Tenant Switcher UI + Layout Update"
  ["mt-step-04-tenant-pages"]="Step 4: Tenant Management Pages Upgrade"
  ["mt-step-05-permissions"]="Step 5: Permission-Aware UI"
  ["mt-step-06-onboarding"]="Step 6: Onboarding / Integration Wizard"
  ["mt-step-07-sample-app"]="Step 7: Sample App Dynamic Tenant"
  ["mt-step-08-regression-polish"]="Step 8: Test Regression Fix + Polish"
  ["mt-step-09-test-login-tenant"]="Step 9: Test — Login + Tenant Context"
  ["mt-step-10-test-tenant-mgmt"]="Step 10: Test — Tenant Management Flow"
  ["mt-step-11-test-client-guide"]="Step 11: Test — Client + Integration Guide"
  ["mt-step-12-test-sample-app"]="Step 12: Test — Sample App Integration"
  ["mt-step-13-test-permissions"]="Step 13: Test — Permission Isolation"
)

declare -A STEP_DEPS=(
  ["mt-step-01-backend-me"]=""
  ["mt-step-02-tenant-store"]="mt-step-01-backend-me"
  ["mt-step-03-tenant-switcher"]="mt-step-02-tenant-store"
  ["mt-step-04-tenant-pages"]="mt-step-03-tenant-switcher"
  ["mt-step-05-permissions"]="mt-step-03-tenant-switcher"
  ["mt-step-06-onboarding"]="mt-step-05-permissions"
  ["mt-step-07-sample-app"]="mt-step-06-onboarding"
  ["mt-step-08-regression-polish"]="mt-step-07-sample-app"
  ["mt-step-09-test-login-tenant"]="mt-step-08-regression-polish"
  ["mt-step-10-test-tenant-mgmt"]="mt-step-09-test-login-tenant"
  ["mt-step-11-test-client-guide"]="mt-step-10-test-tenant-mgmt"
  ["mt-step-12-test-sample-app"]="mt-step-11-test-client-guide"
  ["mt-step-13-test-permissions"]="mt-step-08-regression-polish"
)

deps_met() {
  local deps="${STEP_DEPS[$1]}"
  if [[ -z "$deps" ]]; then
    return 0
  fi
  local dep
  for dep in $deps; do
    local s
    s=$(get_step_status "$dep")
    if [[ "$s" != "done" ]]; then
      return 1
    fi
  done
  return 0
}

# ============================================================================
# Dashboard
# ============================================================================

show_dashboard() {
  echo ""
  echo -e "${BOLD}======== Bastion Multi-Tenant PromptBook ========${NC}"
  echo ""

  local done_count=0 running_count=0 failed_count=0 pending_count=0

  echo -e "  ${BOLD}--- Build ---${NC}"
  for step in "${BUILD_STEPS[@]}"; do
    local status
    status=$(get_step_status "$step")
    local icon
    case "$status" in
      done)        icon="${GREEN}done${NC}";        ((done_count++)) ;;
      running)     icon="${YELLOW}running${NC}";     ((running_count++)) ;;
      failed)      icon="${RED}failed${NC}";         ((failed_count++)) ;;
      interrupted) icon="${YELLOW}interrupted${NC}"; ((failed_count++)) ;;
      *)           icon="${DIM}pending${NC}";        ((pending_count++)) ;;
    esac
    printf "  %-50s %b\n" "${STEP_NAMES[$step]}" "$icon"
  done

  echo ""
  echo -e "  ${BOLD}--- Browser Tests ---${NC}"
  for step in "${TEST_STEPS[@]}"; do
    local status
    status=$(get_step_status "$step")
    local icon
    case "$status" in
      done)        icon="${GREEN}done${NC}";        ((done_count++)) ;;
      running)     icon="${YELLOW}running${NC}";     ((running_count++)) ;;
      failed)      icon="${RED}failed${NC}";         ((failed_count++)) ;;
      interrupted) icon="${YELLOW}interrupted${NC}"; ((failed_count++)) ;;
      *)           icon="${DIM}pending${NC}";        ((pending_count++)) ;;
    esac
    printf "  %-50s %b\n" "${STEP_NAMES[$step]}" "$icon"
  done

  echo ""
  echo -e "  ${GREEN}Done: $done_count${NC}  ${YELLOW}Running: $running_count${NC}  ${RED}Failed/Int: $failed_count${NC}  ${DIM}Pending: $pending_count${NC}  Total: ${#ALL_STEPS[@]}"
  echo -e "${BOLD}=================================================${NC}"
  echo ""
}

# ============================================================================
# Process Management
# ============================================================================

CHILD_PIDS=()

register_pid() {
  CHILD_PIDS+=("$1")
  echo "$1" >> "$PID_FILE"
}

kill_pid() {
  local pid="$1"
  if kill -0 "$pid" 2>/dev/null; then
    log "Stopping process tree (PID $pid)..."
    kill -TERM -"$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    sleep 1
    kill -0 "$pid" 2>/dev/null && kill -KILL -"$pid" 2>/dev/null || true
  fi
}

cleanup() {
  echo ""
  warn "Interrupt received — cleaning up..."

  local pid
  for pid in "${CHILD_PIDS[@]}"; do
    kill_pid "$pid"
  done

  local step
  for step in "${ALL_STEPS[@]}"; do
    local s
    s=$(get_step_status "$step")
    if [[ "$s" == "running" ]]; then
      set_step_status "$step" "interrupted"
      warn "Marked $step as interrupted"
    fi
  done

  rm -f "$PID_FILE"
  echo ""
  show_dashboard
  log "State saved to $STATE_FILE — run the script again to resume."
  exit 130
}

trap cleanup SIGINT SIGTERM

# Kill stale processes from previous run
if [[ -f "$PID_FILE" ]]; then
  while IFS= read -r pid; do
    [[ -z "$pid" ]] && continue
    if kill -0 "$pid" 2>/dev/null; then
      warn "Killing stale process from previous run (PID $pid)"
      kill_pid "$pid"
    fi
  done < "$PID_FILE"
  rm -f "$PID_FILE"
fi

# Fix any steps stuck in "running" from a previous crash
fix_stale_running() {
  local step
  for step in "${ALL_STEPS[@]}"; do
    local s
    s=$(get_step_status "$step")
    if [[ "$s" == "running" ]]; then
      local pid
      pid=$(get_step_field "$step" "pid")
      if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
        : # Actually still running
      else
        warn "Step $step was stuck in 'running' (process gone) — marking as interrupted"
        set_step_status "$step" "interrupted"
      fi
    fi
  done
}

# ============================================================================
# Service Management (auto-start for browser tests)
# ============================================================================

kill_port() {
  local port="$1"
  local pid
  pid=$(lsof -ti :"$port" 2>/dev/null || true)
  if [[ -n "$pid" ]]; then
    log "Killing process on port $port (PID $pid)..."
    kill -TERM $pid 2>/dev/null || true
    sleep 1
    kill -0 $pid 2>/dev/null && kill -KILL $pid 2>/dev/null || true
  fi
}

start_services() {
  log "Auto-starting services for browser tests..."

  # Kill existing processes on required ports
  kill_port 3000   # auth-server
  kill_port 5173   # bastion-ui
  kill_port 5174   # sample-app
  kill_port 4000   # sample-api
  sleep 2

  # Start via the existing start-services script
  "$BASTION_DIR/scripts/start-services.sh" || {
    fail "Failed to start services via start-services.sh"
    return 1
  }

  # Also start sample-app and sample-api if they exist
  if [[ -d "$BASTION_DIR/apps/sample-app" ]]; then
    log "Starting sample-app..."
    cd "$BASTION_DIR"
    pnpm --filter @bastion/sample-app dev > /tmp/sample-app.log 2>&1 &
    success "sample-app started (PID $!, log: /tmp/sample-app.log)"
  fi

  if [[ -d "$BASTION_DIR/apps/sample-api" ]]; then
    log "Starting sample-api..."
    cd "$BASTION_DIR"
    pnpm --filter @bastion/sample-api dev > /tmp/sample-api.log 2>&1 &
    success "sample-api started (PID $!, log: /tmp/sample-api.log)"
  fi

  # Wait for health
  log "Waiting for services to become healthy..."
  local ok=true
  local elapsed=0
  local max_wait=45
  while [[ $elapsed -lt $max_wait ]]; do
    if curl -sf http://localhost:3000/health > /dev/null 2>&1 && \
       curl -sf http://localhost:5173 > /dev/null 2>&1; then
      ok=true
      break
    fi
    ok=false
    sleep 2
    ((elapsed+=2))
  done

  if [[ "$ok" == true ]]; then
    success "All required services are healthy"
    return 0
  else
    fail "Services did not become healthy within ${max_wait}s"
    return 1
  fi
}

check_services() {
  log "Checking required services..."
  local ok=true

  if ! curl -sf http://localhost:3000/health > /dev/null 2>&1; then
    fail "auth-server is NOT running at http://localhost:3000"
    ok=false
  else
    success "auth-server is running"
  fi

  if ! curl -sf http://localhost:5173 > /dev/null 2>&1; then
    fail "bastion-ui is NOT running at http://localhost:5173"
    ok=false
  else
    success "bastion-ui is running"
  fi

  # sample-app check is non-fatal for most tests
  if ! curl -sf http://localhost:5174 > /dev/null 2>&1; then
    warn "sample-app may not be running at http://localhost:5174 (Step 12 may fail)"
  else
    success "sample-app is running"
  fi

  if [[ "$ok" == false ]]; then
    return 1
  fi
  return 0
}

ensure_services() {
  if check_services 2>/dev/null; then
    success "Services already running"
    return 0
  fi
  log "Services not running — auto-starting..."
  start_services
}

# ============================================================================
# Claude Runner
# ============================================================================

run_prompt() {
  local step_name="$1"
  local prompt="$2"
  local log_file="$LOG_DIR/${step_name}.log"

  local status
  status=$(get_step_status "$step_name")

  # Skip completed
  if [[ "$status" == "done" ]]; then
    success "Skipping ${STEP_NAMES[$step_name]} (already done)"
    return 0
  fi

  # Build the prompt — prepend continuation notice for interrupted/failed
  local full_prompt="$prompt"
  if [[ "$status" == "interrupted" || "$status" == "failed" ]]; then
    warn "${STEP_NAMES[$step_name]} was previously ${status} — continuing"
    full_prompt="IMPORTANT: This step was previously started but interrupted. Check what files and code already exist in the project. Do NOT recreate or overwrite files that already exist and are correct. Continue from where the previous run left off and complete the remaining work.

${prompt}"
  fi

  log "Starting: ${STEP_NAMES[$step_name]}"
  echo "$full_prompt" > "$LOG_DIR/${step_name}.prompt.txt"

  set_step_status "$step_name" "running"

  claude --dangerously-skip-permissions \
    -p "$full_prompt" \
    --output-format text \
    2>&1 | tee "$log_file" &
  local claude_pid=$!
  register_pid "$claude_pid"
  set_step_status "$step_name" "running" "$claude_pid"

  local exit_code=0
  wait "$claude_pid" || exit_code=$?

  if [[ $exit_code -eq 0 ]]; then
    set_step_status "$step_name" "done"
    success "${STEP_NAMES[$step_name]} completed"
    echo ""
    return 0
  else
    set_step_status "$step_name" "failed"
    fail "${STEP_NAMES[$step_name]} FAILED (exit code $exit_code, see $log_file)"
    echo ""
    return 1
  fi
}

# ============================================================================
# PROMPTS — extracted from PromptBook-MultiTenant.md
# ============================================================================

read -r -d '' PROMPT_01 <<'PROMPT' || true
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
   - Add updateTenant method to the AdminService interface
   - Implement: findTenantById, strip undefined, call updateTenant from auth-db, audit log
   - Wire into the return object

3. ADD getCurrentUser to AdminService:
   - findUserById(db, userId), throw NotFoundError if missing, sanitizeUser()

4. ADD getUserTenants to AdminService:
   - Call authzClient.listObjects({ user: `user:${userId}`, relation: 'member', type: 'tenant' })
   - Extract UUIDs, resolve each via findTenantById, filter nulls, sanitizeTenant()
   - Fallback: if authzClient unavailable, return user's primary tenant from DB

5. ADD routes in apps/auth-server/src/routes/admin.ts:
   a. GET /api/v1/admin/users/me — no permission check, returns current user
   b. GET /api/v1/admin/users/me/tenants — no permission check, returns user's tenants
   c. PATCH /api/v1/admin/tenants/:id — requires can_manage_tenants on system:platform
   IMPORTANT: "me" routes MUST be registered BEFORE /users/:id

6. ADD tests for all new endpoints and service methods

CONSTRAINTS:
- "me" routes must NOT require x-tenant-id header
- "me" routes MUST be before /users/:id to avoid path collision
- No raw SQL — use Drizzle
- Secrets never in logs

VALIDATION:
pnpm --filter @bastion/auth-types test && pnpm --filter @bastion/auth-types typecheck
pnpm --filter @bastion/auth-server test && pnpm --filter @bastion/auth-server typecheck && pnpm lint

DONE WHEN: All three new endpoints work, all existing tests pass, new tests cover happy+error paths.
PROMPT

read -r -d '' PROMPT_02 <<'PROMPT' || true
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

BUILD:

1. CREATE apps/bastion-ui/src/stores/tenant-store.ts:
   Zustand store with: currentTenantId, currentTenant, availableTenants, isLoading, isPlatformAdmin
   Actions: setCurrentTenant, fetchAvailableTenants (GET /admin/users/me/tenants), checkPlatformAdmin, clear
   Persist currentTenantId to localStorage 'bastion-current-tenant'
   Register callback for API client (same pattern as registerAuthCallbacks)

2. MODIFY apps/bastion-ui/src/lib/api-client.ts:
   Add registerTenantCallback. In buildHeaders, use getTenantId() || env.tenantId as fallback.

3. MODIFY apps/bastion-ui/src/stores/auth-store.ts:
   After signIn/signUp/initialize: fetch tenant context. In clearAuth: clear tenant store.

4. MODIFY apps/bastion-ui/src/components/layout/protected-route.tsx:
   Check tenant loading state after auth check.

5. CREATE apps/bastion-ui/src/hooks/use-tenant.ts

6. ADD MSW handlers for /admin/users/me, /admin/users/me/tenants, /admin/tenants

7. ADD tests for tenant-store and updated api-client

CONSTRAINTS:
- Avoid circular imports via callback pattern
- Keep VITE_TENANT_ID as fallback
- All existing tests must pass

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build && pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
PROMPT

read -r -d '' PROMPT_03 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent building the tenant switcher and layout updates for @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/components/layout/topbar.tsx — current topbar
- apps/bastion-ui/src/components/layout/sidebar.tsx — current sidebar
- apps/bastion-ui/src/components/layout/admin-layout.tsx — layout wrapper
- apps/bastion-ui/src/stores/tenant-store.ts — tenant store (Step 2)
- apps/bastion-ui/src/hooks/use-tenant.ts — tenant hook (Step 2)
- apps/bastion-ui/src/components/ui/popover.tsx — Popover component
- apps/bastion-ui/src/components/ui/badge.tsx — Badge component
- apps/bastion-ui/src/lib/query-client.ts — for cache invalidation

BUILD:

1. CREATE apps/bastion-ui/src/components/shared/tenant-switcher.tsx:
   Popover showing current tenant + dropdown of available tenants. On switch: setCurrentTenant,
   invalidate all queries, show toast. Static label if only one tenant. Nothing if zero.

2. CREATE apps/bastion-ui/src/components/shared/platform-admin-badge.tsx:
   Badge with Crown icon when isPlatformAdmin is true.

3. MODIFY topbar.tsx: Add TenantSwitcher and PlatformAdminBadge.

4. MODIFY sidebar.tsx: Split nav into TENANT_NAV_ITEMS (always shown) and
   PLATFORM_NAV_ITEMS (Tenants — only for platform admins).

5. ADD tests for tenant-switcher, platform-admin-badge, sidebar permission behavior.

CONSTRAINTS:
- TenantSwitcher must invalidate ALL TanStack Query caches on switch
- Mobile responsive
- No API calls from switcher — reads store only

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build && pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
PROMPT

read -r -d '' PROMPT_04 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent upgrading tenant management pages in @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/admin/tenants/tenants-list.tsx — current list
- apps/bastion-ui/src/pages/admin/tenants/tenant-detail.tsx — current detail (read-only)
- apps/bastion-ui/src/services/tenants-api.ts — tenant API service
- apps/bastion-ui/src/pages/admin/users/user-detail.tsx — edit form pattern reference
- apps/bastion-ui/src/stores/tenant-store.ts — for currentTenantId

BUILD:

1. MODIFY tenants-api.ts: Add updateTenant(id, body) method.

2. CREATE tenant-edit-form.tsx: React Hook Form with name, plan fields. Pre-fill from tenant data.

3. MODIFY tenant-detail.tsx: Add Tabs ("Details" + "Integration Guide").
   Details: edit form + delete. Integration Guide: tenant ID copy, Quick Start steps with SDK code snippets.

4. MODIFY tenants-list.tsx: Add "Tenant ID" column, "Current" badge for active tenant.

5. ADD tests and MSW handlers for PATCH /admin/tenants/:id.

CONSTRAINTS:
- Code snippets must be static strings
- Copy-to-clipboard via navigator.clipboard.writeText
- Follow existing page patterns

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build && pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
PROMPT

read -r -d '' PROMPT_05 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent building permission-aware rendering for @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/stores/tenant-store.ts — has isPlatformAdmin
- apps/bastion-ui/src/stores/auth-store.ts — has user
- apps/bastion-ui/src/components/layout/sidebar.tsx — already splits nav (Step 3)
- apps/bastion-ui/src/components/layout/protected-route.tsx — route guard
- apps/bastion-ui/src/app.tsx — router

BUILD:

1. CREATE hooks/use-permissions.ts: Pure hook returning isPlatformAdmin, canManageTenants,
   canManageUsers, canManageClients, canManageRoles, currentTenantId, userId.

2. CREATE components/shared/require-permission.tsx: Conditional render wrapper.

3. CREATE components/layout/permission-route.tsx: Route guard with Access Denied fallback.

4. MODIFY app.tsx: Wrap tenant routes in PermissionRoute.

5. MODIFY dashboard.tsx: Conditional tenant stat card, Quick Actions section.

6. ADD tests for usePermissions, PermissionRoute, RequirePermission.

CONSTRAINTS:
- Client-side checks for UX only — server enforces via OpenFGA
- No API calls in usePermissions

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build && pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
PROMPT

read -r -d '' PROMPT_06 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent building the onboarding wizard for @bastion/bastion-ui.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/admin/clients/client-create.tsx — client creation
- apps/bastion-ui/src/components/forms/client-form.tsx — client form
- apps/bastion-ui/src/services/clients-api.ts — client API
- apps/bastion-ui/src/pages/auth/mfa-enroll.tsx — multi-step wizard pattern
- apps/bastion-ui/src/hooks/use-tenant.ts — tenant context

BUILD:

1. CREATE pages/admin/getting-started.tsx: 5-step wizard:
   Step 1: Create/Choose Client
   Step 2: Your Credentials (tenant ID, client ID, secret — copy buttons)
   Step 3: Install SDK (npm/pnpm/yarn tabs)
   Step 4: Add Auth (React/Next.js/Fastify/Express tabs with code snippets using actual IDs)
   Step 5: Test checklist + links

2. ADD route in app.tsx: /admin/getting-started

3. MODIFY sidebar.tsx: Add "Getting Started" with Rocket icon at top of tenant nav.

4. MODIFY dashboard.tsx: Add "Getting Started" card when 0 clients exist.

5. ADD tests for wizard steps.

CONSTRAINTS:
- Code snippets as static strings with interpolated values
- Wizard state is local useState, not persisted
- Optional — never forced redirect

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build && pnpm --filter @bastion/bastion-ui test

Fix ALL issues until every command passes.
PROMPT

read -r -d '' PROMPT_07 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent upgrading the sample-app for dynamic tenant configuration.

REFERENCE FILES (read ALL of these first):
- apps/sample-app/src/config/env.ts — current VITE_TENANT_ID
- apps/sample-app/src/lib/auth-client.ts — bastionClient creation
- apps/sample-app/src/stores/auth-store.ts — Zustand auth store
- apps/sample-app/src/app.tsx — routes
- apps/sample-app/src/components/layout.tsx — layout
- apps/sample-app/src/components/protected-route.tsx — route guard

BUILD:

1. CREATE stores/config-store.ts: Zustand with persist. tenantId, clientId, apiBaseUrl, isConfigured.
   Default tenantId from VITE_TENANT_ID env fallback.

2. MODIFY lib/auth-client.ts: getAuthClient() reads from config store, lazy create + cache.

3. CREATE pages/setup.tsx: "Connect to Bastion" — Tenant ID, Client ID, API URL fields.
   Save & Connect, Reset Configuration buttons.

4. MODIFY app.tsx: Add /setup route. Root redirect based on config state.

5. MODIFY layout.tsx: Tenant chip in nav, Reconfigure link.

6. MODIFY dashboard.tsx: Connection Info section.

7. ADD tests for config-store and setup page.

CONSTRAINTS:
- VITE_TENANT_ID as fallback
- Config persists to localStorage
- Clearing config clears auth state

VALIDATION:
pnpm --filter @bastion/sample-app typecheck && pnpm --filter @bastion/sample-app lint
pnpm --filter @bastion/sample-app build && pnpm --filter @bastion/sample-app test

Fix ALL issues until every command passes.
PROMPT

read -r -d '' PROMPT_08 <<'PROMPT' || true
Read AGENTS.md fully. You are the Test Agent ensuring quality across @bastion/bastion-ui and @bastion/sample-app.

1. RUN FULL TEST SUITE:
   pnpm --filter @bastion/bastion-ui test
   pnpm --filter @bastion/sample-app test

2. Fix EACH failing test by reading the test + source. Common breakages:
   a. api-client.test.ts — buildHeaders now uses registerTenantCallback
   b. auth-store.test.ts — signIn/signUp now call tenant store
   c. protected-route.test.tsx — now checks tenant context
   d. sidebar tests — nav split by permission
   e. topbar tests — TenantSwitcher + PlatformAdminBadge
   f. tenants-list.test.tsx — "Current" badge
   g. dashboard.test.tsx — getting started card + permission-based stats

3. Ensure ALL MSW handlers exist for new endpoints.

4. RUN COVERAGE: pnpm --filter @bastion/bastion-ui test:coverage (>= 90%)

5. FINAL POLISH: loading states, error states, responsive, dark mode.

6. Update README.md files for bastion-ui and sample-app.

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
pnpm --filter @bastion/bastion-ui build && pnpm --filter @bastion/bastion-ui test
pnpm --filter @bastion/bastion-ui test:coverage
pnpm --filter @bastion/sample-app typecheck && pnpm --filter @bastion/sample-app lint
pnpm --filter @bastion/sample-app build && pnpm --filter @bastion/sample-app test
pnpm --filter @bastion/auth-server test
pnpm typecheck && pnpm lint

Fix ALL issues until EVERY command passes.

DONE WHEN: All tests pass, coverage >= 90%, zero TS/lint errors, all apps build.
PROMPT

read -r -d '' PROMPT_09 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Sign in, verify dashboard loads, verify tenant switcher works.

STEPS:
1. Navigate to http://localhost:5173/sign-up
   Create account: mt-test-{timestamp}@bastion.dev / MultiTenant123! / MT Test User
   → VERIFY: Redirected to dashboard

2. Check topbar:
   → VERIFY: Tenant switcher visible with tenant name (not empty)

3. Check dashboard:
   → VERIFY: Loads without errors, stat cards show data
   → VERIFY: "Getting Started" card appears

4. Check sidebar:
   → VERIFY: Nav items: Dashboard, Getting Started, Users, Clients, Roles, Sessions, Settings

5. Click tenant switcher dropdown:
   → VERIFY: Shows available tenants with check mark on current

IF ANY STEP FAILS:
1. Screenshot, check /tmp/auth-server.log, check console errors
2. Fix code, validate, restart, re-test

DONE WHEN: Sign-in succeeds, tenant switcher works, dashboard loads.
PROMPT

read -r -d '' PROMPT_10 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create tenant, verify in list, edit, switch to it.

PRECONDITION: Signed in as platform admin (from Step 9).

STEPS:
1. Navigate to /admin/tenants → VERIFY: List loads
2. Click "Create Tenant", fill: Name "Test Organization", Slug "test-org", Plan "pro". Submit.
   → VERIFY: Success, redirected to detail or list
3. On tenant detail: → VERIFY: Name, plan badge, tabs (Details + Integration Guide)
4. Click "Integration Guide": → VERIFY: Tenant ID copyable, SDK snippets visible
5. Open tenant switcher: → VERIFY: "Test Organization" appears. Click to switch.
   → VERIFY: Toast, dashboard refreshes
6. Navigate to /admin/users → VERIFY: Loads (may be empty for new tenant)

IF ANY STEP FAILS: Screenshot, check logs, fix, validate, restart, re-test.

DONE WHEN: Create → list → integration guide → switch context → data refreshes.
PROMPT

read -r -d '' PROMPT_11 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create OAuth client, verify credentials, check Getting Started wizard.

PRECONDITION: Signed in, on "Test Organization" tenant (from Step 10).

STEPS:
1. Navigate to /admin/clients → VERIFY: List loads
2. Click "Create Client": Name "My Test App", Type "spa", Redirect URI "http://localhost:3001/callback". Submit.
   → VERIFY: Created, Client ID shown
3. Go to clients list → VERIFY: "My Test App" appears
4. Navigate to /admin/getting-started:
   → VERIFY: Wizard loads, Step 1 shows existing client
   Select it, click Next
   → VERIFY: Step 2 shows Tenant ID and Client ID with copy buttons

IF ANY STEP FAILS: Screenshot, check logs, fix, validate, re-test.

DONE WHEN: Client created, credentials visible, wizard shows correct info.
PROMPT

read -r -d '' PROMPT_12 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test cross-app integration.
Base URLs: bastion-ui http://localhost:5173, sample-app http://localhost:5174

Read AGENTS.md before starting.

TEST CASE: Configure sample-app with bastion-ui credentials, sign in.

PRECONDITION: bastion-ui, auth-server, sample-app running. Tenant + client from Steps 10-11.

STEPS:
1. From bastion-ui: get Tenant ID (tenants detail → Integration Guide) and Client ID (clients list)
2. Navigate to http://localhost:5174 → VERIFY: Setup page or sign-in
3. On /setup: Enter Tenant ID, Client ID, empty API URL. Click "Save & Connect"
   → VERIFY: Redirected to /sign-in
4. Create a user in bastion-ui for this tenant if needed
5. Sign in at sample-app with that user → VERIFY: Dashboard loads, correct tenant context

IF ANY STEP FAILS: Check ports, CORS, config store, fix, restart, re-test.

DONE WHEN: Sample app configured + sign-in works + correct tenant context.
PROMPT

read -r -d '' PROMPT_13 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test permission isolation.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Sign in as non-platform-admin, verify restricted access.

STEPS:
1. Sign out from current session
2. Sign in as platform admin → switch to "Test Organization" → create user:
   regular@test-org.dev / RegularUser123! / Regular User
3. Sign out, sign in as regular@test-org.dev
   → VERIFY: Dashboard loads
4. Check sidebar: → VERIFY: "Tenants" NOT visible, other items visible
5. Check topbar: → VERIFY: No "Platform Admin" badge
6. Navigate to /admin/tenants → VERIFY: Access Denied or redirect
7. Navigate to /admin/users → VERIFY: Can see users
8. Navigate to /admin/clients → VERIFY: Can view clients
9. Navigate to /admin/roles → VERIFY: Can view roles

IF ANY STEP FAILS: Check user creation, OpenFGA tuples, isPlatformAdmin, fix, re-test.

DONE WHEN: Non-platform-admin blocked from tenants, can manage own tenant resources.
PROMPT

# ============================================================================
# CLI
# ============================================================================

init_state

RUN_MODE="all"
SINGLE_STEP=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --reset)
      echo '{}' > "$STATE_FILE"
      rm -f "$LOG_DIR"/*.log "$LOG_DIR"/*.prompt.txt
      success "State reset. All steps marked as pending."
      show_dashboard
      exit 0
      ;;
    --status)
      fix_stale_running
      show_dashboard
      exit 0
      ;;
    --retry)
      log "Resetting failed/interrupted steps..."
      for step in "${ALL_STEPS[@]}"; do
        local_s=$(get_step_status "$step")
        if [[ "$local_s" == "failed" || "$local_s" == "interrupted" ]]; then
          set_step_status "$step" "pending"
          log "  Reset $step → pending"
        fi
      done
      ;;
    --build-only)
      RUN_MODE="build"
      ;;
    --tests-only)
      RUN_MODE="tests"
      ;;
    --step)
      shift
      SINGLE_STEP="$1"
      RUN_MODE="single"
      ;;
    *)
      echo "Usage: $0 [--reset|--status|--retry|--build-only|--tests-only|--step N]"
      exit 1
      ;;
  esac
  shift
done

fix_stale_running
show_dashboard
log "Starting Multi-Tenant PromptBook execution (mode: $RUN_MODE)..."
log "State file: $STATE_FILE"
log "Logs: $LOG_DIR"
echo ""

# ============================================================================
# Step runner helper
# ============================================================================

run_step_if_ready() {
  local step="$1"
  local prompt="$2"
  if deps_met "$step"; then
    run_prompt "$step" "$prompt" || {
      fail "Stopping: $step failed. Fix and re-run the script."
      show_dashboard
      exit 1
    }
  else
    warn "Skipping $step — dependencies not met"
  fi
}

declare -A STEP_NUM_MAP=(
  [1]="mt-step-01-backend-me"
  [2]="mt-step-02-tenant-store"
  [3]="mt-step-03-tenant-switcher"
  [4]="mt-step-04-tenant-pages"
  [5]="mt-step-05-permissions"
  [6]="mt-step-06-onboarding"
  [7]="mt-step-07-sample-app"
  [8]="mt-step-08-regression-polish"
  [9]="mt-step-09-test-login-tenant"
  [10]="mt-step-10-test-tenant-mgmt"
  [11]="mt-step-11-test-client-guide"
  [12]="mt-step-12-test-sample-app"
  [13]="mt-step-13-test-permissions"
)

declare -A STEP_PROMPT_MAP=(
  ["mt-step-01-backend-me"]="$PROMPT_01"
  ["mt-step-02-tenant-store"]="$PROMPT_02"
  ["mt-step-03-tenant-switcher"]="$PROMPT_03"
  ["mt-step-04-tenant-pages"]="$PROMPT_04"
  ["mt-step-05-permissions"]="$PROMPT_05"
  ["mt-step-06-onboarding"]="$PROMPT_06"
  ["mt-step-07-sample-app"]="$PROMPT_07"
  ["mt-step-08-regression-polish"]="$PROMPT_08"
  ["mt-step-09-test-login-tenant"]="$PROMPT_09"
  ["mt-step-10-test-tenant-mgmt"]="$PROMPT_10"
  ["mt-step-11-test-client-guide"]="$PROMPT_11"
  ["mt-step-12-test-sample-app"]="$PROMPT_12"
  ["mt-step-13-test-permissions"]="$PROMPT_13"
)

# ============================================================================
# EXECUTION
# ============================================================================

case "$RUN_MODE" in
  single)
    if [[ -z "$SINGLE_STEP" ]]; then
      fail "No step number provided. Usage: --step N"
      exit 1
    fi
    step_id="${STEP_NUM_MAP[$SINGLE_STEP]:-}"
    if [[ -z "$step_id" ]]; then
      fail "Invalid step number: $SINGLE_STEP (valid: 1-13)"
      exit 1
    fi

    # Auto-start services for test steps
    if [[ "$SINGLE_STEP" -ge 9 ]]; then
      ensure_services || exit 1
    fi

    prompt="${STEP_PROMPT_MAP[$step_id]}"
    run_prompt "$step_id" "$prompt" || {
      fail "Step $SINGLE_STEP failed."
      show_dashboard
      exit 1
    }
    ;;

  build)
    for step in "${BUILD_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done
    ;;

  tests)
    ensure_services || exit 1
    for step in "${TEST_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done
    ;;

  all)
    for step in "${BUILD_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done

    log "Build steps complete. Starting services for browser tests..."
    ensure_services || {
      warn "Could not start services. Run manually then re-run: $0 --tests-only"
      show_dashboard
      exit 0
    }

    for step in "${TEST_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done
    ;;
esac

# ============================================================================
# DONE
# ============================================================================

rm -f "$PID_FILE"
echo ""
show_dashboard
success "Multi-Tenant PromptBook execution complete!"

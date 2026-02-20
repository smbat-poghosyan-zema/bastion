#!/usr/bin/env bash
set -uo pipefail

# ============================================================================
# Bastion Platform Admin PromptBook Runner
#
# Tests and upgrades platform admin capabilities: promote/demote users,
# cross-tenant views, aggregated dashboard.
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
#   ./scripts/run-promptbook-platform-admin.sh              # Run all steps
#   ./scripts/run-promptbook-platform-admin.sh --build-only # Build steps only (1-7)
#   ./scripts/run-promptbook-platform-admin.sh --tests-only # Test steps only (8-13)
#   ./scripts/run-promptbook-platform-admin.sh --step 3     # Single step
#   ./scripts/run-promptbook-platform-admin.sh --reset      # Wipe state
#   ./scripts/run-promptbook-platform-admin.sh --status     # Show status
#   ./scripts/run-promptbook-platform-admin.sh --retry      # Retry failed
# ============================================================================

BASTION_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STATE_FILE="$BASTION_DIR/.promptbook-platform-admin-state.json"
LOG_DIR="$BASTION_DIR/logs/promptbook-platform-admin"
PID_FILE="$BASTION_DIR/.promptbook-platform-admin-pids"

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
  "pa-step-01-promote-endpoint"
  "pa-step-02-platform-endpoints"
  "pa-step-03-dashboard-upgrade"
  "pa-step-04-cross-tenant-lists"
  "pa-step-05-promote-button"
  "pa-step-06-revoke-sessions"
  "pa-step-07-regression-polish"
  "pa-step-08-test-dashboard"
  "pa-step-09-test-cross-tenant-users"
  "pa-step-10-test-cross-tenant-clients"
  "pa-step-11-test-create-tenant"
  "pa-step-12-test-promote-user"
  "pa-step-13-test-crud-cycle"
  "pa-step-14-fix-filter-pagination"
)

BUILD_STEPS=(
  "pa-step-01-promote-endpoint"
  "pa-step-02-platform-endpoints"
  "pa-step-03-dashboard-upgrade"
  "pa-step-04-cross-tenant-lists"
  "pa-step-05-promote-button"
  "pa-step-06-revoke-sessions"
  "pa-step-07-regression-polish"
  "pa-step-14-fix-filter-pagination"
)

TEST_STEPS=(
  "pa-step-08-test-dashboard"
  "pa-step-09-test-cross-tenant-users"
  "pa-step-10-test-cross-tenant-clients"
  "pa-step-11-test-create-tenant"
  "pa-step-12-test-promote-user"
  "pa-step-13-test-crud-cycle"
)

declare -A STEP_NAMES=(
  ["pa-step-01-promote-endpoint"]="Step 1: Backend — Promote/Demote Platform Admin"
  ["pa-step-02-platform-endpoints"]="Step 2: Backend — Cross-Tenant Platform Endpoints"
  ["pa-step-03-dashboard-upgrade"]="Step 3: UI — Platform Dashboard Upgrade"
  ["pa-step-04-cross-tenant-lists"]="Step 4: UI — Cross-Tenant User & Client Lists"
  ["pa-step-05-promote-button"]="Step 5: UI — Promote/Demote Platform Admin Button"
  ["pa-step-06-revoke-sessions"]="Step 6: Backend — Revoke Sessions on Demote"
  ["pa-step-07-regression-polish"]="Step 7: Test Regression Fix + Polish"
  ["pa-step-08-test-dashboard"]="Step 8: Test — Platform Admin Login + Dashboard"
  ["pa-step-09-test-cross-tenant-users"]="Step 9: Test — Cross-Tenant User List"
  ["pa-step-10-test-cross-tenant-clients"]="Step 10: Test — Cross-Tenant Client List"
  ["pa-step-11-test-create-tenant"]="Step 11: Test — Create Tenant + Verify"
  ["pa-step-12-test-promote-user"]="Step 12: Test — Promote User to Platform Admin"
  ["pa-step-13-test-crud-cycle"]="Step 13: Test — Full CRUD Cycle"
  ["pa-step-14-fix-filter-pagination"]="Step 14: Fix — Tenant Filter Pagination"
)

declare -A STEP_DEPS=(
  ["pa-step-01-promote-endpoint"]=""
  ["pa-step-02-platform-endpoints"]="pa-step-01-promote-endpoint"
  ["pa-step-03-dashboard-upgrade"]="pa-step-02-platform-endpoints"
  ["pa-step-04-cross-tenant-lists"]="pa-step-02-platform-endpoints pa-step-03-dashboard-upgrade"
  ["pa-step-05-promote-button"]="pa-step-01-promote-endpoint"
  ["pa-step-06-revoke-sessions"]="pa-step-01-promote-endpoint"
  ["pa-step-07-regression-polish"]="pa-step-04-cross-tenant-lists pa-step-05-promote-button pa-step-06-revoke-sessions"
  ["pa-step-08-test-dashboard"]="pa-step-07-regression-polish"
  ["pa-step-09-test-cross-tenant-users"]="pa-step-08-test-dashboard"
  ["pa-step-10-test-cross-tenant-clients"]="pa-step-08-test-dashboard"
  ["pa-step-11-test-create-tenant"]="pa-step-08-test-dashboard"
  ["pa-step-12-test-promote-user"]="pa-step-08-test-dashboard pa-step-11-test-create-tenant"
  ["pa-step-13-test-crud-cycle"]="pa-step-08-test-dashboard"
  ["pa-step-14-fix-filter-pagination"]="pa-step-04-cross-tenant-lists"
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
  echo -e "${BOLD}======== Bastion Platform Admin PromptBook ========${NC}"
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
  echo -e "${BOLD}===================================================${NC}"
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
  sleep 2

  # Start via the existing start-services script
  "$BASTION_DIR/scripts/start-services.sh" || {
    fail "Failed to start services via start-services.sh"
    return 1
  }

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
# PROMPTS — extracted from PromptBook-PlatformAdmin.md
# ============================================================================

read -r -d '' PROMPT_01 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_02 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_03 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_04 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_05 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_06 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_07 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_08 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_09 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_10 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_11 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_12 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_13 <<'PROMPT' || true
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
PROMPT

read -r -d '' PROMPT_14 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent fixing a P3 pagination bug in the cross-tenant "All Tenants" tabs.

BUG DESCRIPTION:
In both the users and clients "All Tenants" tabs, pagination metadata (page number, total pages)
comes directly from the server response, but the tenant filter is applied client-side. When a user
filters by a specific tenant, the table may show fewer rows but the pagination still shows the
unfiltered page count. For example, filtering to 2 users still shows "Page 1 of 3" because the
server returned 3 pages of unfiltered data. Clicking to page 2 shows "No users found."

Additionally, when the tenant filter changes, the page number is not reset to 1, so users can
end up on an out-of-range page.

REFERENCE FILES (read ALL of these first):
- apps/bastion-ui/src/pages/admin/users/all-tenants-users-tab.tsx — the "All Tenants" users tab
- apps/bastion-ui/src/pages/admin/clients/all-tenants-clients-tab.tsx — the "All Tenants" clients tab
- apps/bastion-ui/src/components/shared/data-table.tsx — DataTable component with pagination interface
- apps/bastion-ui/src/tests/unit/pages/users-list-platform.test.tsx — existing users platform tests
- apps/bastion-ui/src/tests/unit/pages/clients-list-platform.test.tsx — existing clients platform tests
- apps/bastion-ui/src/tests/mocks/handlers.ts — MSW handlers for platform endpoints

FIX:

1. MODIFY apps/bastion-ui/src/pages/admin/users/all-tenants-users-tab.tsx:
   a. When tenantFilter !== 'all', compute pagination from the filtered data:
      - const pageSize = 20;
      - const filteredTotal = filteredUsers.length;
      - const computedTotalPages = Math.max(1, Math.ceil(filteredTotal / pageSize));
      - Pass computedTotalPages to DataTable instead of data.pagination.totalPages
      - Also clamp the current page: if page > computedTotalPages, reset to 1
   b. When tenantFilter === 'all', use the server pagination as-is (current behavior)
   c. Reset page to 1 when tenant filter changes:
      - Update the onValueChange handler for the Select component:
        onValueChange={(value) => { setTenantFilter(value); setPage(1); }}
   d. Slice filteredUsers for the current page when filtering client-side:
      - When tenantFilter !== 'all':
        const paginatedUsers = filteredUsers.slice((page - 1) * pageSize, page * pageSize);
        Pass paginatedUsers to DataTable instead of filteredUsers
      - When tenantFilter === 'all':
        Pass filteredUsers as-is (server already paginated)
   e. Update the pagination prop passed to DataTable:
      - When tenantFilter !== 'all':
        pagination: { page, totalPages: computedTotalPages, onPageChange: setPage }
      - When tenantFilter === 'all':
        Use data.pagination as currently done

2. MODIFY apps/bastion-ui/src/pages/admin/clients/all-tenants-clients-tab.tsx:
   Apply the exact same fix pattern as the users tab:
   a. Compute pagination from filtered data when filter is active
   b. Reset page to 1 on filter change
   c. Slice filteredClients for client-side pagination
   d. Pass computed pagination to DataTable

3. ADD/UPDATE tests:
   File: apps/bastion-ui/src/tests/unit/pages/users-list-platform.test.tsx
   Add these test cases:
   - Test: "should reset page to 1 when tenant filter changes"
     Setup: isPlatformAdmin=true, switch to All Tenants tab
     Action: somehow change page (if possible), then change tenant filter
     Assert: verify the page resets (the displayed data corresponds to page 1)
   - Test: "should show correct pagination when filtering by tenant"
     Setup: isPlatformAdmin=true, mock platform users endpoint to return multiple pages
     Action: switch to All Tenants tab, apply tenant filter
     Assert: pagination reflects filtered count, not server total

   File: apps/bastion-ui/src/tests/unit/pages/clients-list-platform.test.tsx
   Add matching test cases for the clients tab.

   Update MSW handlers if needed:
   - To test pagination properly, consider updating the platform users handler to return
     more users (e.g., 25 users across 2 tenants) so that filtering by one tenant
     produces fewer pages than the unfiltered view.

CONSTRAINTS:
- Keep the fix minimal — only change pagination logic, don't refactor other parts
- pageSize should be 20 (matching the existing limit parameter)
- When tenantFilter === 'all', behavior must remain identical to current (server pagination)
- When filtering client-side, pagination must reflect the filtered data count
- Page must reset to 1 on filter change to prevent showing empty pages
- Follow existing code patterns and import styles
- Keep files under 300 lines

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui build && pnpm --filter @bastion/bastion-ui test

DONE WHEN:
- Tenant filter pagination shows correct page count based on filtered data
- Page resets to 1 when tenant filter changes
- Client-side filtered data is correctly paginated (sliced per page)
- Server pagination still works correctly when "All Tenants" filter is selected
- All existing tests still pass
- New tests cover the pagination fix
- Both users and clients tabs are fixed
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
log "Starting Platform Admin PromptBook execution (mode: $RUN_MODE)..."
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
  [1]="pa-step-01-promote-endpoint"
  [2]="pa-step-02-platform-endpoints"
  [3]="pa-step-03-dashboard-upgrade"
  [4]="pa-step-04-cross-tenant-lists"
  [5]="pa-step-05-promote-button"
  [6]="pa-step-06-revoke-sessions"
  [7]="pa-step-07-regression-polish"
  [8]="pa-step-08-test-dashboard"
  [9]="pa-step-09-test-cross-tenant-users"
  [10]="pa-step-10-test-cross-tenant-clients"
  [11]="pa-step-11-test-create-tenant"
  [12]="pa-step-12-test-promote-user"
  [13]="pa-step-13-test-crud-cycle"
  [14]="pa-step-14-fix-filter-pagination"
)

declare -A STEP_PROMPT_MAP=(
  ["pa-step-01-promote-endpoint"]="$PROMPT_01"
  ["pa-step-02-platform-endpoints"]="$PROMPT_02"
  ["pa-step-03-dashboard-upgrade"]="$PROMPT_03"
  ["pa-step-04-cross-tenant-lists"]="$PROMPT_04"
  ["pa-step-05-promote-button"]="$PROMPT_05"
  ["pa-step-06-revoke-sessions"]="$PROMPT_06"
  ["pa-step-07-regression-polish"]="$PROMPT_07"
  ["pa-step-08-test-dashboard"]="$PROMPT_08"
  ["pa-step-09-test-cross-tenant-users"]="$PROMPT_09"
  ["pa-step-10-test-cross-tenant-clients"]="$PROMPT_10"
  ["pa-step-11-test-create-tenant"]="$PROMPT_11"
  ["pa-step-12-test-promote-user"]="$PROMPT_12"
  ["pa-step-13-test-crud-cycle"]="$PROMPT_13"
  ["pa-step-14-fix-filter-pagination"]="$PROMPT_14"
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
      fail "Invalid step number: $SINGLE_STEP (valid: 1-14)"
      exit 1
    fi

    # Auto-start services for test steps
    if [[ "$SINGLE_STEP" -ge 8 ]]; then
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
success "Platform Admin PromptBook execution complete!"

#!/usr/bin/env bash
set -uo pipefail

# ============================================================================
# Bastion Production PromptBook Runner
#
# Runs fix prompts (Steps 1-7) and browser test prompts (Steps 8-17)
# from PromptBook-Production.md.
#
# Features:
#   - Persistent state: tracks done/running/failed/pending per step
#   - Resumable: re-run the script and it skips completed steps
#   - --fixes-only: run only Steps 1-7
#   - --tests-only: run only Steps 8-17 (requires running services)
#   - --step N: run a single step
#   - Process cleanup: SIGINT/SIGTERM kills child Claude processes
#
# Usage:
#   ./scripts/run-promptbook-production.sh              # Run all steps
#   ./scripts/run-promptbook-production.sh --fixes-only # Fix steps only
#   ./scripts/run-promptbook-production.sh --tests-only # Test steps only
#   ./scripts/run-promptbook-production.sh --step 3     # Single step
#   ./scripts/run-promptbook-production.sh --reset      # Wipe state
#   ./scripts/run-promptbook-production.sh --status     # Show status
#   ./scripts/run-promptbook-production.sh --retry      # Retry failed
# ============================================================================

BASTION_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STATE_FILE="$BASTION_DIR/.promptbook-production-state.json"
LOG_DIR="$BASTION_DIR/logs/promptbook-production"
PID_FILE="$BASTION_DIR/.promptbook-production-pids"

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
# State Management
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

dir_name = os.path.dirname('${STATE_FILE}')
fd, tmp = tempfile.mkstemp(dir=dir_name, suffix='.tmp')
with os.fdopen(fd, 'w') as f:
    json.dump(state, f, indent=2)
os.replace(tmp, '${STATE_FILE}')
PYEOF
}

# ============================================================================
# Step Registry
# ============================================================================

ALL_STEPS=(
  "prod-step-01-keys"
  "prod-step-02-fga-bootstrap"
  "prod-step-03-auto-admin"
  "prod-step-04-delete-body"
  "prod-step-05-logout"
  "prod-step-06-token-refresh"
  "prod-step-07-tenant-list"
  "prod-step-08-test-signup"
  "prod-step-09-test-signout"
  "prod-step-10-test-signin"
  "prod-step-11-test-create-user"
  "prod-step-12-test-user-detail"
  "prod-step-13-test-roles"
  "prod-step-14-test-clients"
  "prod-step-15-test-sessions"
  "prod-step-16-test-mfa"
  "prod-step-17-test-regression"
)

FIX_STEPS=(
  "prod-step-01-keys"
  "prod-step-02-fga-bootstrap"
  "prod-step-03-auto-admin"
  "prod-step-04-delete-body"
  "prod-step-05-logout"
  "prod-step-06-token-refresh"
  "prod-step-07-tenant-list"
)

TEST_STEPS=(
  "prod-step-08-test-signup"
  "prod-step-09-test-signout"
  "prod-step-10-test-signin"
  "prod-step-11-test-create-user"
  "prod-step-12-test-user-detail"
  "prod-step-13-test-roles"
  "prod-step-14-test-clients"
  "prod-step-15-test-sessions"
  "prod-step-16-test-mfa"
  "prod-step-17-test-regression"
)

declare -A STEP_NAMES=(
  ["prod-step-01-keys"]="Step 1: Persist ES256 Signing Keys"
  ["prod-step-02-fga-bootstrap"]="Step 2: Bootstrap OpenFGA Model"
  ["prod-step-03-auto-admin"]="Step 3: Auto-Grant Admin Permissions"
  ["prod-step-04-delete-body"]="Step 4: Fix DELETE Empty Body"
  ["prod-step-05-logout"]="Step 5: Fix Logout Flow"
  ["prod-step-06-token-refresh"]="Step 6: Fix Token Refresh"
  ["prod-step-07-tenant-list"]="Step 7: Tenant List Endpoint"
  ["prod-step-08-test-signup"]="Step 8: Test — Fresh Sign-Up"
  ["prod-step-09-test-signout"]="Step 9: Test — Sign-Out Guard"
  ["prod-step-10-test-signin"]="Step 10: Test — Sign-In"
  ["prod-step-11-test-create-user"]="Step 11: Test — Create User"
  ["prod-step-12-test-user-detail"]="Step 12: Test — User Detail/Edit"
  ["prod-step-13-test-roles"]="Step 13: Test — Roles"
  ["prod-step-14-test-clients"]="Step 14: Test — Clients"
  ["prod-step-15-test-sessions"]="Step 15: Test — Sessions"
  ["prod-step-16-test-mfa"]="Step 16: Test — MFA TOTP"
  ["prod-step-17-test-regression"]="Step 17: Test — Full Regression"
)

# Sequential dependencies — each step depends on the previous
declare -A STEP_DEPS=(
  ["prod-step-01-keys"]=""
  ["prod-step-02-fga-bootstrap"]="prod-step-01-keys"
  ["prod-step-03-auto-admin"]="prod-step-02-fga-bootstrap"
  ["prod-step-04-delete-body"]="prod-step-03-auto-admin"
  ["prod-step-05-logout"]="prod-step-04-delete-body"
  ["prod-step-06-token-refresh"]="prod-step-05-logout"
  ["prod-step-07-tenant-list"]="prod-step-06-token-refresh"
  ["prod-step-08-test-signup"]="prod-step-07-tenant-list"
  ["prod-step-09-test-signout"]="prod-step-08-test-signup"
  ["prod-step-10-test-signin"]="prod-step-09-test-signout"
  ["prod-step-11-test-create-user"]="prod-step-10-test-signin"
  ["prod-step-12-test-user-detail"]="prod-step-11-test-create-user"
  ["prod-step-13-test-roles"]="prod-step-12-test-user-detail"
  ["prod-step-14-test-clients"]="prod-step-13-test-roles"
  ["prod-step-15-test-sessions"]="prod-step-14-test-clients"
  ["prod-step-16-test-mfa"]="prod-step-15-test-sessions"
  ["prod-step-17-test-regression"]="prod-step-16-test-mfa"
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
  echo -e "${BOLD}========== Bastion Production PromptBook ==========${NC}"
  echo ""

  local done_count=0 running_count=0 failed_count=0 pending_count=0

  echo -e "  ${BOLD}--- Fixes ---${NC}"
  for step in "${FIX_STEPS[@]}"; do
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
    printf "  %-46s %b\n" "${STEP_NAMES[$step]}" "$icon"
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
    printf "  %-46s %b\n" "${STEP_NAMES[$step]}" "$icon"
  done

  echo ""
  echo -e "  ${GREEN}Done: $done_count${NC}  ${YELLOW}Running: $running_count${NC}  ${RED}Failed/Int: $failed_count${NC}  ${DIM}Pending: $pending_count${NC}  Total: ${#ALL_STEPS[@]}"
  echo -e "${BOLD}====================================================${NC}"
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
# Service Health Check
# ============================================================================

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
    echo ""
    fail "Required services are not running. Start them first:"
    echo "  ./scripts/start-services.sh"
    echo ""
    return 1
  fi
  return 0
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

  if [[ "$status" == "done" ]]; then
    success "Skipping ${STEP_NAMES[$step_name]} (already done)"
    return 0
  fi

  local full_prompt="$prompt"
  if [[ "$status" == "interrupted" || "$status" == "failed" ]]; then
    warn "${STEP_NAMES[$step_name]} was previously ${status} — continuing from where it left off"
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
# PROMPTS
# ============================================================================

read -r -d '' PROMPT_01 <<'PROMPT' || true
Read AGENTS.md fully. You are the Core Agent.

PROBLEM: The auth-server generates a fresh ES256 key pair on every restart (inside resolveServices() in apps/auth-server/src/server.ts). This means every server restart invalidates all previously issued access tokens.

FIX:
1. Read packages/auth-core/src/tokens/signing-keys.ts. Check if serializeKeyPair() and deserializeKeyPair() already exist. If not, implement them:
   - serializeKeyPair(keyPair) → JSON string with JWK-exported private + public key
   - deserializeKeyPair(json) → reconstructed CryptoKeyPair using jose importJWK

2. Modify apps/auth-server/src/server.ts resolveServices():
   - After confirming fastify.valkey exists, attempt to GET a stored key pair from Valkey using key "bastion:signing-keys:es256"
   - If found, deserialize and use it
   - If not found, generate a new key pair, serialize it, and SET in Valkey (no expiration)
   - The key ID should be read from config or default to "bastion-key-1"

3. Add tests:
   - Unit test for serializeKeyPair/deserializeKeyPair round-trip
   - Unit test in auth-server that verifies resolveServices reads from Valkey cache when key exists

CONSTRAINTS:
- Use jose library for JWK export/import
- Do NOT change the key algorithm — must remain ES256
- Handle errors gracefully: if Valkey read fails, fall back to generating a new key pair

VALIDATION:
pnpm --filter @bastion/auth-core test && pnpm --filter @bastion/auth-server test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_02 <<'PROMPT' || true
Read AGENTS.md fully. You are the API Agent.

PROBLEM: The OpenFGA store requires an authorization model before any permission checks work. Currently there is no auto-bootstrap — if the model is not manually written, all admin routes fail with AUTHZ_CHECK_FAILED (500).

FIX:
1. Read packages/auth-authz/src/models/authorization-model.json (the FGA model).
2. Read packages/auth-authz/src/models/model-loader.ts for loadAuthorizationModel().
3. Read packages/auth-authz/src/client/openfga-client.ts for writeModel().

4. In apps/auth-server/src/server.ts resolveServices(), after the authzClient is created:
   - Import authorization-model.json
   - Call loadAuthorizationModel() to parse it
   - Call authzClient.writeModel() with the parsed model
   - Wrap in try/catch: if writeModel fails, log a warning but don't crash
   - Log on success: "Authorization model bootstrapped"

5. Add a test that verifies the bootstrap happens during createApp().

CONSTRAINTS:
- Model write happens ONCE on startup, not on every request
- Use existing authzClient.writeModel() method
- If authzClient creation itself fails, skip bootstrap gracefully

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm --filter @bastion/auth-authz test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_03 <<'PROMPT' || true
Read AGENTS.md fully. You are the Core Agent.

PROBLEM: After sign-up, users have no OpenFGA permissions. The admin dashboard returns 403 for everything because no relationship tuples exist.

FIX:
1. Read apps/auth-server/src/services/auth-service.ts. Find the signUp function.
2. Ensure AuthServiceDeps has optional authzClient?: AuthzClient.

3. After successful user creation in signUp:
   a. Count existing users in the tenant (query DB)
   b. If FIRST user (count was 0 before sign-up):
      - Write FGA tuples: user:{userId} → admin → tenant:{tenantId}
      - Write: user:{userId} → member → tenant:{tenantId}
      - Write: user:{userId} → admin → system:platform
      - Log: "First user in tenant — granted admin permissions"
   c. If NOT first user:
      - Write only: user:{userId} → member → tenant:{tenantId}
   d. Wrap ALL tuple writes in try/catch — never cause sign-up to fail

4. Verify apps/auth-server/src/server.ts passes authzClient to createAuthService.

5. Add tests:
   - signUp grants admin+member tuples when first in tenant
   - signUp grants only member when tenant has users
   - signUp succeeds even if writeTuple throws
   - signUp works when authzClient is undefined

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_04 <<'PROMPT' || true
Read AGENTS.md fully. You are the API Agent.

PROBLEM: The bastion-ui API client sends DELETE requests with Content-Type: application/json and an empty body. Fastify rejects empty JSON bodies with 400.

FIX:
1. Read apps/bastion-ui/src/lib/api-client.ts. Find how HTTP requests are constructed.

2. Fix the request builder for DELETE method:
   - Do NOT set Content-Type for DELETE requests unless body is explicitly provided
   - Do NOT set body for DELETE requests unless explicitly provided

3. Check these files for DELETE calls that pass empty bodies:
   - apps/bastion-ui/src/pages/admin/sessions/sessions-list.tsx
   - apps/bastion-ui/src/pages/admin/users/ (user delete)
   - apps/bastion-ui/src/pages/admin/clients/ (client delete)
   - apps/bastion-ui/src/pages/admin/roles/ (role delete)
   - apps/bastion-ui/src/pages/admin/tenants/ (tenant delete)

4. If auth-server DELETE endpoints expect a body (e.g., sessionId in body), keep the body. The fix is specifically for DELETE calls that send EMPTY bodies.

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_05 <<'PROMPT' || true
Read AGENTS.md fully. You are the API Agent.

PROBLEM: Sign-out may not properly send the refresh token to the server, and may not fully clear client-side state.

FIX:
1. Read apps/bastion-ui/src/stores/auth-store.ts. Find the signOut/logout function.
2. Read apps/auth-server/src/routes/auth.ts. Find the logout endpoint and what it expects.

3. Fix the UI signOut function:
   a. Send the stored refresh token in the logout request body
   b. On success OR failure, clear ALL auth state (tokens, user info)
   c. Clear react-query cache (queryClient.clear())
   d. Redirect to /sign-in
   e. Never throw errors if logout API fails — always sign out locally

4. Make sure the token refresh interceptor doesn't try to refresh during logout.

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_06 <<'PROMPT' || true
Read AGENTS.md fully. You are the API Agent.

PROBLEM: When the access token expires (15min TTL), API calls return 401. The UI should auto-refresh and retry.

FIX:
1. Read apps/bastion-ui/src/lib/api-client.ts.
2. Read apps/bastion-ui/src/stores/auth-store.ts.
3. Read apps/auth-server/src/routes/auth.ts for the refresh endpoint.

4. Implement or fix the 401 interceptor in the API client:
   a. On 401 (except login/refresh/logout):
      - Get refresh token from auth store
      - Call refresh endpoint
      - On success: update auth store with new tokens
      - Retry original request with new access token
      - On refresh failure: sign out
   b. Handle concurrent 401s: only ONE refresh at a time (promise lock)
      - First 401 triggers refresh, stores promise
      - Subsequent 401s await same promise
      - After refresh completes, clear promise

5. Ensure refresh endpoint URL is NOT intercepted (no infinite loop).

VALIDATION:
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_07 <<'PROMPT' || true
Read AGENTS.md fully. You are the API Agent.

PROBLEM: The admin UI has a tenants list page but the backend may lack GET /api/v1/admin/tenants with pagination.

FIX:
1. Read apps/auth-server/src/routes/admin.ts. Check if GET /admin/tenants exists. If not, add it.

2. Read apps/auth-server/src/services/admin-service.ts. Check if listTenants() exists. If not, add:
   - Accept pagination (page, limit)
   - Query tenants with LIMIT/OFFSET
   - Return { data: Tenant[], pagination: { page, limit, total } }
   - Requires can_read_tenants on system:platform

3. Read apps/bastion-ui/src/pages/admin/tenants/tenants-list.tsx. Fix to call the correct endpoint.

4. Add tests for listTenants endpoint.

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm --filter @bastion/bastion-ui typecheck && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_08 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Fresh user sign-up creates account and redirects to dashboard.

STEPS:
1. Navigate to http://localhost:5173/sign-up
   → VERIFY: Sign-up form is visible with email, password, confirm password fields

2. Fill in the form with a unique email (e.g., testuser-$(date +%s)@bastion.dev), password TestPassword123!, confirm password TestPassword123!
   Click submit
   → VERIFY: No error messages, redirected to dashboard

3. Check dashboard content
   → VERIFY: Dashboard loads without 403 or 500 errors, some data visible

IF ANY STEP FAILS:
1. Take a screenshot and describe what you see
2. Check auth-server logs: read /tmp/auth-server.log (last 50 lines)
3. Fix the code
4. Run: pnpm typecheck && pnpm lint
5. Restart server if backend changed
6. Re-test the failing step

DONE WHEN: Fresh sign-up succeeds and dashboard shows data without errors.
PROMPT

read -r -d '' PROMPT_09 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Sign-out clears session and protected routes redirect to sign-in.

STEPS:
1. Confirm you're signed in (dashboard visible)
2. Click sign-out / logout button
   → VERIFY: Redirected to /sign-in, no errors
3. Navigate to http://localhost:5173/admin/dashboard
   → VERIFY: Redirected to /sign-in
4. Navigate to http://localhost:5173/admin/users
   → VERIFY: Redirected to /sign-in

IF ANY STEP FAILS: fix code, validate, re-test.
DONE WHEN: Sign-out works, all protected routes redirect to sign-in.
PROMPT

read -r -d '' PROMPT_10 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Sign in with the account from Step 8.

STEPS:
1. Navigate to http://localhost:5173/sign-in
   → VERIFY: Sign-in form visible
2. Enter the credentials used in Step 8 (check logs/promptbook-production/prod-step-08-test-signup.log for the email used). Password: TestPassword123!
   → VERIFY: No errors, redirected to dashboard
3. Navigate to http://localhost:5173/admin/users
   → VERIFY: Users list loads

IF ANY STEP FAILS: check auth-server logs, fix code, validate, re-test.
DONE WHEN: Sign-in succeeds, dashboard and admin pages load.
PROMPT

read -r -d '' PROMPT_11 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create a new user via the admin panel.

PRECONDITION: Signed in as admin.

STEPS:
1. Navigate to http://localhost:5173/admin/users → VERIFY: Users list loads
2. Click "Create User" or similar button → VERIFY: Form appears
3. Fill: Email=newuser@bastion.dev, Password=NewUser123!Pass, any other required fields
   Click submit → VERIFY: Success, user in list

IF ANY STEP FAILS: check server logs, fix code, validate, restart if needed, re-test.
DONE WHEN: Admin can create user and see them in list.
PROMPT

read -r -d '' PROMPT_12 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: View user details and edit user information.

PRECONDITION: Signed in as admin. At least one user exists.

STEPS:
1. Navigate to /admin/users → VERIFY: List loads
2. Click a user → VERIFY: Detail page with info
3. Click Edit → VERIFY: Form with pre-filled data
4. Change display name → Save → VERIFY: Updated value shown
5. Back to list → VERIFY: Updated name in list

IF ANY STEP FAILS: fix code, validate, restart if needed, re-test.
DONE WHEN: View and edit user works end-to-end.
PROMPT

read -r -d '' PROMPT_13 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create a role and assign it to a user.

STEPS:
1. Navigate to /admin/roles → VERIFY: Roles list loads
2. Create role "editor" with description → VERIFY: Appears in list
3. Navigate to a user detail page
4. Assign "editor" role → VERIFY: Role shown on user

IF ANY STEP FAILS: check routes, fix code, validate, restart, re-test.
DONE WHEN: Create role + assign role works end-to-end.
PROMPT

read -r -d '' PROMPT_14 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Create an OAuth client application.

STEPS:
1. Navigate to /admin/clients → VERIFY: Clients list loads
2. Create client "Test App" with any required fields → VERIFY: Success, in list
3. Click to view details → VERIFY: Config shown

IF ANY STEP FAILS: fix code, validate, restart, re-test.
DONE WHEN: Create client and view details works.
PROMPT

read -r -d '' PROMPT_15 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: View and revoke sessions.

STEPS:
1. Navigate to /admin/sessions → VERIFY: Sessions list loads, at least one visible
2. Check session info displayed
3. Revoke a session → VERIFY: Removed from list, no 400 error

IF ANY STEP FAILS: check DELETE body fix (Step 4), fix code, re-test.
DONE WHEN: Sessions page loads and revocation works.
PROMPT

read -r -d '' PROMPT_16 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: MFA TOTP enrollment UI.

STEPS:
1. Find MFA settings page (try /admin/settings/mfa, /admin/mfa, /settings/security, or nav menu)
   → VERIFY: Page loads
2. Click "Enable TOTP" or "Set up Authenticator"
   → VERIFY: QR code displayed, secret key shown
3. Verify input field for code and confirm button exist

NOTE: Cannot complete full TOTP verification in browser test. Verify enrollment UI works.

IF ANY STEP FAILS: fix code, validate, re-test.
DONE WHEN: MFA enrollment UI shows QR code and input fields.
PROMPT

read -r -d '' PROMPT_17 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Full end-to-end regression.

STEPS:
1. Sign out (if signed in) → VERIFY: /sign-in
2. Sign up: regression-$(date +%s)@bastion.dev / RegressionTest123! → VERIFY: Dashboard
3. Check dashboard loads → VERIFY: No errors
4. Create user: regression-user@bastion.dev / RegressionUser123! → VERIFY: In list
5. View user detail → VERIFY: Info displayed
6. Create role "tester" → VERIFY: In list
7. Assign "tester" to user → VERIFY: Role shown
8. Create client "Regression App" → VERIFY: In list
9. Check sessions → VERIFY: Current session visible
10. Sign out → VERIFY: /sign-in, protected routes blocked
11. Sign in with step 2 account → VERIFY: Dashboard, data persisted
12. Navigate all admin pages → VERIFY: All load without errors

IF ANY STEP FAILS: fix, validate, restart if needed, resume from failed step.
DONE WHEN: All 12 steps pass. Bastion UI is production-ready.
PROMPT

# ============================================================================
# CLI
# ============================================================================

init_state

# Parse arguments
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
    --fixes-only)
      RUN_MODE="fixes"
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
      echo "Usage: $0 [--reset|--status|--retry|--fixes-only|--tests-only|--step N]"
      exit 1
      ;;
  esac
  shift
done

fix_stale_running
show_dashboard
log "Starting Production PromptBook execution (mode: $RUN_MODE)..."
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

# Map step numbers to step IDs and prompts
declare -A STEP_NUM_MAP=(
  [1]="prod-step-01-keys"
  [2]="prod-step-02-fga-bootstrap"
  [3]="prod-step-03-auto-admin"
  [4]="prod-step-04-delete-body"
  [5]="prod-step-05-logout"
  [6]="prod-step-06-token-refresh"
  [7]="prod-step-07-tenant-list"
  [8]="prod-step-08-test-signup"
  [9]="prod-step-09-test-signout"
  [10]="prod-step-10-test-signin"
  [11]="prod-step-11-test-create-user"
  [12]="prod-step-12-test-user-detail"
  [13]="prod-step-13-test-roles"
  [14]="prod-step-14-test-clients"
  [15]="prod-step-15-test-sessions"
  [16]="prod-step-16-test-mfa"
  [17]="prod-step-17-test-regression"
)

declare -A STEP_PROMPT_MAP=(
  ["prod-step-01-keys"]="$PROMPT_01"
  ["prod-step-02-fga-bootstrap"]="$PROMPT_02"
  ["prod-step-03-auto-admin"]="$PROMPT_03"
  ["prod-step-04-delete-body"]="$PROMPT_04"
  ["prod-step-05-logout"]="$PROMPT_05"
  ["prod-step-06-token-refresh"]="$PROMPT_06"
  ["prod-step-07-tenant-list"]="$PROMPT_07"
  ["prod-step-08-test-signup"]="$PROMPT_08"
  ["prod-step-09-test-signout"]="$PROMPT_09"
  ["prod-step-10-test-signin"]="$PROMPT_10"
  ["prod-step-11-test-create-user"]="$PROMPT_11"
  ["prod-step-12-test-user-detail"]="$PROMPT_12"
  ["prod-step-13-test-roles"]="$PROMPT_13"
  ["prod-step-14-test-clients"]="$PROMPT_14"
  ["prod-step-15-test-sessions"]="$PROMPT_15"
  ["prod-step-16-test-mfa"]="$PROMPT_16"
  ["prod-step-17-test-regression"]="$PROMPT_17"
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
      fail "Invalid step number: $SINGLE_STEP (valid: 1-17)"
      exit 1
    fi

    # For test steps, verify services are running
    if [[ "$SINGLE_STEP" -ge 8 ]]; then
      check_services || exit 1
    fi

    prompt="${STEP_PROMPT_MAP[$step_id]}"
    run_prompt "$step_id" "$prompt" || {
      fail "Step $SINGLE_STEP failed."
      show_dashboard
      exit 1
    }
    ;;

  fixes)
    for step in "${FIX_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done
    ;;

  tests)
    check_services || exit 1
    for step in "${TEST_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done
    ;;

  all)
    # Run fix steps
    for step in "${FIX_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done

    # Check services before test steps
    log "Fix steps complete. Checking services for browser tests..."
    if ! check_services; then
      warn "Services not running. Start them to continue with test steps:"
      echo "  ./scripts/start-services.sh"
      echo "  Then re-run: $0 --tests-only"
      show_dashboard
      exit 0
    fi

    # Run test steps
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
success "Production PromptBook execution complete!"

#!/usr/bin/env bash
set -uo pipefail

# ============================================================================
# Bastion Client PromptBook Runner
#
# Builds a sample client app + sample API that use Bastion for auth,
# then tests them via browser.
#
# Usage:
#   ./scripts/run-promptbook-client.sh              # Run all steps
#   ./scripts/run-promptbook-client.sh --build-only # Build steps only (1-5)
#   ./scripts/run-promptbook-client.sh --tests-only # Test steps only (6-10)
#   ./scripts/run-promptbook-client.sh --step 3     # Single step
#   ./scripts/run-promptbook-client.sh --reset      # Wipe state
#   ./scripts/run-promptbook-client.sh --status     # Show status
#   ./scripts/run-promptbook-client.sh --retry      # Retry failed
# ============================================================================

BASTION_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STATE_FILE="$BASTION_DIR/.promptbook-client-state.json"
LOG_DIR="$BASTION_DIR/logs/promptbook-client"
PID_FILE="$BASTION_DIR/.promptbook-client-pids"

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
  "client-step-01-jwks"
  "client-step-02-scaffold"
  "client-step-03-auth-layer"
  "client-step-04-pages"
  "client-step-05-sample-api"
  "client-step-06-test-signup"
  "client-step-07-test-signout"
  "client-step-08-test-signin"
  "client-step-09-test-profile"
  "client-step-10-test-regression"
)

BUILD_STEPS=(
  "client-step-01-jwks"
  "client-step-02-scaffold"
  "client-step-03-auth-layer"
  "client-step-04-pages"
  "client-step-05-sample-api"
)

TEST_STEPS=(
  "client-step-06-test-signup"
  "client-step-07-test-signout"
  "client-step-08-test-signin"
  "client-step-09-test-profile"
  "client-step-10-test-regression"
)

declare -A STEP_NAMES=(
  ["client-step-01-jwks"]="Step 1: Add JWKS Endpoint"
  ["client-step-02-scaffold"]="Step 2: Scaffold sample-app"
  ["client-step-03-auth-layer"]="Step 3: Auth Layer"
  ["client-step-04-pages"]="Step 4: Pages & Router"
  ["client-step-05-sample-api"]="Step 5: Create sample-api"
  ["client-step-06-test-signup"]="Step 6: Test — Sign-Up"
  ["client-step-07-test-signout"]="Step 7: Test — Sign-Out"
  ["client-step-08-test-signin"]="Step 8: Test — Sign-In"
  ["client-step-09-test-profile"]="Step 9: Test — Profile + API"
  ["client-step-10-test-regression"]="Step 10: Test — Regression"
)

declare -A STEP_DEPS=(
  ["client-step-01-jwks"]=""
  ["client-step-02-scaffold"]="client-step-01-jwks"
  ["client-step-03-auth-layer"]="client-step-02-scaffold"
  ["client-step-04-pages"]="client-step-03-auth-layer"
  ["client-step-05-sample-api"]="client-step-04-pages"
  ["client-step-06-test-signup"]="client-step-05-sample-api"
  ["client-step-07-test-signout"]="client-step-06-test-signup"
  ["client-step-08-test-signin"]="client-step-07-test-signout"
  ["client-step-09-test-profile"]="client-step-08-test-signin"
  ["client-step-10-test-regression"]="client-step-09-test-profile"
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
  echo -e "${BOLD}========== Bastion Client PromptBook ==========${NC}"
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
    printf "  %-42s %b\n" "${STEP_NAMES[$step]}" "$icon"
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
    printf "  %-42s %b\n" "${STEP_NAMES[$step]}" "$icon"
  done

  echo ""
  echo -e "  ${GREEN}Done: $done_count${NC}  ${YELLOW}Running: $running_count${NC}  ${RED}Failed/Int: $failed_count${NC}  ${DIM}Pending: $pending_count${NC}  Total: ${#ALL_STEPS[@]}"
  echo -e "${BOLD}================================================${NC}"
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

# Kill stale processes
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
        :
      else
        warn "Step $step was stuck in 'running' — marking as interrupted"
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

  if ! curl -sf http://localhost:5174 > /dev/null 2>&1; then
    fail "sample-app is NOT running at http://localhost:5174"
    ok=false
  else
    success "sample-app is running"
  fi

  # sample-api check is non-fatal (profile page handles it gracefully)
  if ! curl -sf http://localhost:4000/api/me > /dev/null 2>&1; then
    warn "sample-api may not be running at http://localhost:4000 (some tests may fail)"
  else
    success "sample-api is running"
  fi

  if [[ "$ok" == false ]]; then
    echo ""
    fail "Required services are not running. Start them first:"
    echo "  ./scripts/start-services.sh"
    echo "  pnpm --filter @bastion/sample-app dev &"
    echo "  pnpm --filter @bastion/sample-api dev &"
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
# PROMPTS
# ============================================================================

read -r -d '' PROMPT_01 <<'PROMPT' || true
Read AGENTS.md fully. You are the API Agent.

PROBLEM: The auth-server does not expose a JWKS endpoint. The tokenService has getJWKS() (packages/auth-core/src/tokens/token-service.ts line 203) but no route serves it. External services using @bastion/auth-sdk's bastionAuthPlugin need GET /.well-known/jwks.json.

FIX:
1. Read packages/auth-core/src/tokens/token-service.ts — find getJWKS(). It returns Result<JWKS, InternalError>.
2. Read packages/auth-core/src/tokens/signing-keys.ts — find buildJWKS() and exportPublicJWK().
3. Read apps/auth-server/src/server.ts — the tokenService is created in resolveServices().

4. Make tokenService available to routes:
   - Add fastify.decorate('tokenService', tokenService) in resolveServices() after creating it
   - Declare the type augmentation for FastifyInstance

5. Create apps/auth-server/src/routes/well-known.ts (or add to health.ts):
   GET /.well-known/jwks.json
   - No authentication required
   - Calls fastify.tokenService.getJWKS()
   - Returns { keys: [...] }
   - Cache-Control: public, max-age=3600
   - If tokenService not available, return 503

6. Register the route in apps/auth-server/src/server.ts alongside healthRoutes.

7. Add tests:
   - Returns 200 with { keys: [...] }
   - Contains key with kty: "EC", crv: "P-256", alg: "ES256", use: "sig"
   - Has Cache-Control header

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_02 <<'PROMPT' || true
Read AGENTS.md fully. You are the Scaffold Agent.

Create apps/sample-app/ — a minimal React SPA demonstrating Bastion auth integration.

1. package.json: @bastion/sample-app, private, type:module
   Dependencies: react ^19, react-dom ^19, react-router ^7, react-router-dom ^7, zustand ^5, @bastion/auth-sdk workspace:*, @bastion/auth-types workspace:*
   DevDeps: @types/react ^19, @types/react-dom ^19, @vitejs/plugin-react ^4, vite ^6, vitest ^2.1, @vitest/coverage-v8 ^2.1, @testing-library/react ^16, @testing-library/jest-dom ^6, jsdom ^25, typescript ^5.6, @tailwindcss/vite ^4, tailwindcss ^4
   Scripts: dev, build, preview, test, typecheck, lint

2. tsconfig.json: extends ../../tsconfig.base.json, jsx: react-jsx, paths: @/* → ./src/*

3. vite.config.ts: plugins react()+tailwindcss(), port 5174, proxy /api→:3000, /sample-api→:4000 (rewrite path)

4. index.html: title "Sample App — Bastion Auth Demo"

5. src/globals.css: @import "tailwindcss";

6. src/config/env.ts: export VITE_TENANT_ID, VITE_SAMPLE_API_URL

7. Placeholder src/main.tsx and src/app.tsx

8. README.md

9. Run: pnpm install

VALIDATION:
pnpm --filter @bastion/sample-app typecheck && pnpm --filter @bastion/sample-app lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_03 <<'PROMPT' || true
Read AGENTS.md fully. You are the Core Agent.

Implement the auth layer for apps/sample-app/. Read these reference files first:
- packages/auth-sdk/src/client.ts (createBastionClient API)
- packages/auth-sdk/src/types.ts (SDK types)
- apps/bastion-ui/src/stores/auth-store.ts (pattern for Zustand store)
- apps/bastion-ui/src/lib/api-client.ts (pattern for 401 interceptor)

1. src/lib/auth-client.ts: createBastionClient singleton. baseUrl='', tenantId from env.
2. src/lib/api-client.ts: fetch wrapper with Bearer token, 401 interceptor with refresh+retry, promise lock for concurrent 401s.
3. src/stores/auth-store.ts: Zustand with sessionStorage persist. State: accessToken, refreshToken, user (decoded JWT). Actions: signIn, signUp, signOut, refreshSession, initialize. Helper: decodeJwtPayload.
4. src/components/protected-route.tsx: redirect to /sign-in if not authenticated.
5. Unit tests for auth-store and api-client.

VALIDATION:
pnpm --filter @bastion/sample-app test && pnpm --filter @bastion/sample-app typecheck && pnpm --filter @bastion/sample-app lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_04 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent.

Implement pages for apps/sample-app/. Read src/stores/auth-store.ts first. Use plain Tailwind, no component library.

1. src/components/layout.tsx: Nav bar (app title, Dashboard/Profile links, user email, Sign Out button). Outlet for content.
2. src/pages/sign-in.tsx: Email+password form, calls signIn, navigates to /dashboard, error handling, link to /sign-up.
3. src/pages/sign-up.tsx: Email+password+displayName form, calls signUp, navigates to /dashboard, link to /sign-in.
4. src/pages/dashboard.tsx (protected): Shows decoded JWT claims table (sub, email, tenant_id, iat, exp). Live expiry countdown. Raw token display (collapsible).
5. src/pages/profile.tsx (protected): Fetches /sample-api/api/me and /sample-api/api/notes via api-client. Shows user info and notes. Handles errors gracefully.
6. src/app.tsx: Router — public: /sign-in, /sign-up. Protected (Layout+ProtectedRoute): /dashboard, /profile. Root redirects to /dashboard.
7. src/main.tsx: BrowserRouter, globals.css import, auth store initialize.

VALIDATION:
pnpm --filter @bastion/sample-app build && pnpm --filter @bastion/sample-app typecheck && pnpm --filter @bastion/sample-app lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_05 <<'PROMPT' || true
Read AGENTS.md fully. You are the API Agent.

Create apps/sample-api/ — a tiny Fastify server using bastionAuthPlugin from @bastion/auth-sdk/fastify.

Read packages/auth-sdk/src/middleware/fastify-auth.ts to understand the plugin.

1. package.json: @bastion/sample-api, private, type:module. Deps: fastify ^5, @fastify/cors ^10, @bastion/auth-sdk workspace:*. DevDeps: typescript ^5.6, tsx ^4, vitest ^2.1.
2. tsconfig.json: extends ../../tsconfig.base.json, outDir: dist, rootDir: src.
3. src/config/env.ts: PORT=4000, AUTH_SERVER_URL, JWKS_URL (default :3000/.well-known/jwks.json), JWT_ISSUER, JWT_AUDIENCE.
4. src/routes/me.ts: GET /api/me → returns request.bastionUser claims.
5. src/routes/notes.ts: GET /api/notes → returns mock notes array with user's sub embedded.
6. src/server.ts: Fastify + cors (origin :5174) + bastionAuthPlugin(jwksUrl, issuer, audience) + routes. Listen on port 4000.
7. README.md.
8. Basic tests with mocked auth plugin.

IMPORTANT: Check what the auth-server uses as JWT issuer. Read apps/auth-server/src/config/index.ts to find config.token.issuer. The sample-api's JWT_ISSUER must match.

VALIDATION:
pnpm --filter @bastion/sample-api test && pnpm --filter @bastion/sample-api typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_06 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

Read AGENTS.md before starting.

TEST CASE: Sign up and verify dashboard shows JWT claims.

STEPS:
1. Navigate to http://localhost:5174/sign-up → VERIFY: Form visible
2. Fill: email=sampleuser-$(date +%s)@bastion.dev, password=SamplePass123!, displayName=Sample User. Submit.
   → VERIFY: No errors, redirected to /dashboard
3. Check dashboard → VERIFY: Token Claims shows sub, email, tenant_id, exp. Expiry countdown visible.

IF ANY STEP FAILS: screenshot, check logs, fix code, validate, restart, re-test.
DONE WHEN: Sign-up succeeds and dashboard shows decoded JWT claims.
PROMPT

read -r -d '' PROMPT_07 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

TEST CASE: Sign out and verify route guards.

STEPS:
1. Confirm on dashboard → VERIFY: JWT claims visible
2. Click Sign Out → VERIFY: Redirected to /sign-in
3. Navigate to /dashboard → VERIFY: Redirected to /sign-in
4. Navigate to /profile → VERIFY: Redirected to /sign-in

IF ANY STEP FAILS: fix code, validate, re-test.
DONE WHEN: Sign-out works, protected routes redirect.
PROMPT

read -r -d '' PROMPT_08 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

TEST CASE: Sign in with account from Step 6.

STEPS:
1. Navigate to /sign-in → VERIFY: Form visible
2. Enter credentials from Step 6 (check logs/promptbook-client/client-step-06-test-signup.log for email). Password: SamplePass123!
   → VERIFY: Redirected to /dashboard, JWT claims shown

IF ANY STEP FAILS: check auth-server logs, fix code, validate, re-test.
DONE WHEN: Sign-in succeeds, dashboard shows correct data.
PROMPT

read -r -d '' PROMPT_09 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

TEST CASE: Profile page fetches data from sample-api.

PRECONDITION: Signed in. sample-api running on :4000.

STEPS:
1. Verify sample-api is running. If not, start it.
2. Navigate to /profile → VERIFY: Page loads
3. Check User Info section → VERIFY: Shows sub, email, tenant_id from /sample-api/api/me
4. Check Notes section → VERIFY: Shows mock notes from /sample-api/api/notes

IF ANY STEP FAILS: check sample-api, JWKS endpoint, Vite proxy. Fix, restart, re-test.
DONE WHEN: Profile shows user info and notes from sample-api.
PROMPT

read -r -d '' PROMPT_10 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Sample App.
Base URL: http://localhost:5174

TEST CASE: Full end-to-end regression.

STEPS:
1. Sign out → VERIFY: /sign-in
2. Sign up: regression-$(date +%s)@bastion.dev / RegressionTest123! / Regression Tester → VERIFY: /dashboard
3. Dashboard → VERIFY: JWT claims, expiry countdown
4. Profile → VERIFY: User info + notes from sample-api
5. Sign out → VERIFY: /sign-in, /dashboard blocked
6. Sign in with step 2 credentials → VERIFY: Dashboard with same data
7. Navigate all pages → VERIFY: No errors

IF ANY STEP FAILS: fix, validate, restart, resume from failed step.
DONE WHEN: All 7 steps pass. Sample app uses Bastion for auth successfully.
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
log "Starting Client PromptBook execution (mode: $RUN_MODE)..."
log "State file: $STATE_FILE"
log "Logs: $LOG_DIR"
echo ""

# ============================================================================
# Step runner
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
  [1]="client-step-01-jwks"
  [2]="client-step-02-scaffold"
  [3]="client-step-03-auth-layer"
  [4]="client-step-04-pages"
  [5]="client-step-05-sample-api"
  [6]="client-step-06-test-signup"
  [7]="client-step-07-test-signout"
  [8]="client-step-08-test-signin"
  [9]="client-step-09-test-profile"
  [10]="client-step-10-test-regression"
)

declare -A STEP_PROMPT_MAP=(
  ["client-step-01-jwks"]="$PROMPT_01"
  ["client-step-02-scaffold"]="$PROMPT_02"
  ["client-step-03-auth-layer"]="$PROMPT_03"
  ["client-step-04-pages"]="$PROMPT_04"
  ["client-step-05-sample-api"]="$PROMPT_05"
  ["client-step-06-test-signup"]="$PROMPT_06"
  ["client-step-07-test-signout"]="$PROMPT_07"
  ["client-step-08-test-signin"]="$PROMPT_08"
  ["client-step-09-test-profile"]="$PROMPT_09"
  ["client-step-10-test-regression"]="$PROMPT_10"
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
      fail "Invalid step number: $SINGLE_STEP (valid: 1-10)"
      exit 1
    fi

    if [[ "$SINGLE_STEP" -ge 6 ]]; then
      check_services || exit 1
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
    check_services || exit 1
    for step in "${TEST_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done
    ;;

  all)
    for step in "${BUILD_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done

    log "Build steps complete. Checking services for browser tests..."
    if ! check_services; then
      warn "Services not running. Start them to continue with test steps:"
      echo "  ./scripts/start-services.sh"
      echo "  pnpm --filter @bastion/sample-app dev &"
      echo "  pnpm --filter @bastion/sample-api dev &"
      echo "  Then re-run: $0 --tests-only"
      show_dashboard
      exit 0
    fi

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
success "Client PromptBook execution complete!"

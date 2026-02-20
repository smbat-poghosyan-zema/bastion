#!/usr/bin/env bash
set -uo pipefail

# ============================================================================
# Bastion PromptBook Runner v3
#
# Features:
#   - Persistent state: tracks done/running/failed/pending per step
#   - Resumable: re-run the script and it skips completed steps
#   - Interrupted steps: detects and continues from where Claude left off
#   - Process cleanup: SIGINT/SIGTERM kills child Claude processes
#   - Live feedback: real-time Claude output streamed to terminal + log file
#   - Dashboard: shows step statuses on start and after each step
#
# Usage:
#   ./scripts/run-promptbook.sh            # Run (resumes from last state)
#   ./scripts/run-promptbook.sh --reset    # Wipe state and start fresh
#   ./scripts/run-promptbook.sh --status   # Show current state and exit
#   ./scripts/run-promptbook.sh --retry    # Retry failed steps, then run
# ============================================================================

BASTION_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STATE_FILE="$BASTION_DIR/.promptbook-state.json"
LOG_DIR="$BASTION_DIR/logs/promptbook"
PID_FILE="$BASTION_DIR/.promptbook-pids"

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

set_step_session() {
  local step="$1"
  local session_id="$2"
  python3 << PYEOF
import json, os, tempfile

with open('${STATE_FILE}') as f:
    state = json.load(f)

if '${step}' not in state:
    state['${step}'] = {}
state['${step}']['session_id'] = '${session_id}'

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
  "step-00-scaffold"
  "step-01-types"
  "step-02-database"
  "step-03a-tokens"
  "step-03b-passwords-mfa"
  "step-03c-sessions-crypto"
  "step-03d-authz"
  "step-03-merge"
  "step-04a-observability"
  "step-04b-events"
  "step-04-merge"
  "step-05-openapi"
  "step-06-server-shell"
  "step-07-auth-routes"
  "step-08-mfa-routes"
  "step-09-admin-routes"
  "step-10-ci-cd"
  "step-11-security"
  "step-12-sdk"
  "step-13-e2e-tests"
  "step-14-docs-release"
)

declare -A STEP_NAMES=(
  ["step-00-scaffold"]="Step 0: Monorepo Scaffold"
  ["step-01-types"]="Step 1: Shared Types & Errors"
  ["step-02-database"]="Step 2: Database & Migrations"
  ["step-03a-tokens"]="Step 3A: Token Management"
  ["step-03b-passwords-mfa"]="Step 3B: Passwords & MFA"
  ["step-03c-sessions-crypto"]="Step 3C: Sessions & Crypto"
  ["step-03d-authz"]="Step 3D: Authorization (OpenFGA)"
  ["step-03-merge"]="Step 3-MERGE: Reconcile Core"
  ["step-04a-observability"]="Step 4A: Observability"
  ["step-04b-events"]="Step 4B: Event Bus"
  ["step-04-merge"]="Step 4-MERGE: Reconcile Obs+Events"
  ["step-05-openapi"]="Step 5: OpenAPI Spec"
  ["step-06-server-shell"]="Step 6: Fastify Server Shell"
  ["step-07-auth-routes"]="Step 7: Auth Routes"
  ["step-08-mfa-routes"]="Step 8: MFA Routes"
  ["step-09-admin-routes"]="Step 9: Admin Routes"
  ["step-10-ci-cd"]="Step 10: CI/CD Pipeline"
  ["step-11-security"]="Step 11: Security Hardening"
  ["step-12-sdk"]="Step 12: Client SDK"
  ["step-13-e2e-tests"]="Step 13: E2E Integration Tests"
  ["step-14-docs-release"]="Step 14: Docs & Release"
)

declare -A STEP_DEPS=(
  ["step-00-scaffold"]=""
  ["step-01-types"]="step-00-scaffold"
  ["step-02-database"]="step-01-types"
  ["step-03a-tokens"]="step-02-database"
  ["step-03b-passwords-mfa"]="step-02-database"
  ["step-03c-sessions-crypto"]="step-02-database"
  ["step-03d-authz"]="step-02-database"
  ["step-03-merge"]="step-03a-tokens step-03b-passwords-mfa step-03c-sessions-crypto step-03d-authz"
  ["step-04a-observability"]="step-03-merge"
  ["step-04b-events"]="step-03-merge"
  ["step-04-merge"]="step-04a-observability step-04b-events"
  ["step-05-openapi"]="step-04-merge"
  ["step-06-server-shell"]="step-05-openapi"
  ["step-07-auth-routes"]="step-06-server-shell"
  ["step-08-mfa-routes"]="step-07-auth-routes"
  ["step-09-admin-routes"]="step-08-mfa-routes"
  ["step-10-ci-cd"]="step-09-admin-routes"
  ["step-11-security"]="step-10-ci-cd"
  ["step-12-sdk"]="step-11-security"
  ["step-13-e2e-tests"]="step-12-sdk"
  ["step-14-docs-release"]="step-13-e2e-tests"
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
  echo -e "${BOLD}========== Bastion PromptBook Status ==========${NC}"
  echo ""

  local done_count=0 running_count=0 failed_count=0 pending_count=0

  local step
  for step in "${ALL_STEPS[@]}"; do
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
    # Kill entire process group if possible, else just the pid
    kill -TERM -"$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    # Give it a moment, then force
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

  # Mark running steps as interrupted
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

# Fix any steps stuck in "running" from a previous crash (no cleanup ran)
fix_stale_running() {
  local step
  for step in "${ALL_STEPS[@]}"; do
    local s
    s=$(get_step_status "$step")
    if [[ "$s" == "running" ]]; then
      local pid
      pid=$(get_step_field "$step" "pid")
      if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
        : # Actually still running — leave it
      else
        warn "Step $step was stuck in 'running' (process gone) — marking as interrupted"
        set_step_status "$step" "interrupted"
      fi
    fi
  done
}

# ============================================================================
# Claude Runner
# ============================================================================

run_prompt() {
  local step_name="$1"
  local prompt="$2"
  local log_file="$LOG_DIR/${step_name}.log"

  # Check current status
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
    warn "${STEP_NAMES[$step_name]} was previously ${status} — continuing from where it left off"
    full_prompt="IMPORTANT: This step was previously started but interrupted. Check what files and code already exist in the project. Do NOT recreate or overwrite files that already exist and are correct. Continue from where the previous run left off and complete the remaining work.

${prompt}"
  fi

  log "Starting: ${STEP_NAMES[$step_name]}"
  echo "$full_prompt" > "$LOG_DIR/${step_name}.prompt.txt"

  # Mark as running BEFORE launching
  set_step_status "$step_name" "running"

  # Run Claude — direct pipe with tee for live output
  # We do NOT use setsid here so that wait works correctly
  claude --dangerously-skip-permissions \
    -p "$full_prompt" \
    --output-format text \
    2>&1 | tee "$log_file" &
  local claude_pid=$!
  register_pid "$claude_pid"
  set_step_status "$step_name" "running" "$claude_pid"

  # Wait for completion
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

run_parallel() {
  local -a names=()
  local -a prompts=()
  local -a launched_pids=()
  local -a launched_names=()

  # Parse name/prompt pairs
  while [[ $# -gt 0 ]]; do
    names+=("$1")
    prompts+=("$2")
    shift 2
  done

  # Launch each step that isn't done
  local i
  for i in "${!names[@]}"; do
    local name="${names[$i]}"
    local prompt="${prompts[$i]}"
    local status
    status=$(get_step_status "$name")

    if [[ "$status" == "done" ]]; then
      success "Skipping ${STEP_NAMES[$name]} (already done)"
      continue
    fi

    local log_file="$LOG_DIR/${name}.log"
    local full_prompt="$prompt"

    if [[ "$status" == "interrupted" || "$status" == "failed" ]]; then
      warn "${STEP_NAMES[$name]} was previously ${status} — continuing"
      full_prompt="IMPORTANT: This step was previously started but interrupted. Check what files and code already exist in the project. Do NOT recreate or overwrite files that already exist and are correct. Continue from where the previous run left off and complete the remaining work.

${prompt}"
    fi

    log "Starting parallel: ${STEP_NAMES[$name]}"
    echo "$full_prompt" > "$LOG_DIR/${name}.prompt.txt"
    set_step_status "$name" "running"

    # For parallel, output goes to file only (no tee to avoid interleaving)
    claude --dangerously-skip-permissions \
      -p "$full_prompt" \
      --output-format text \
      > "$log_file" 2>&1 &
    local pid=$!
    launched_pids+=("$pid")
    launched_names+=("$name")
    register_pid "$pid"
    set_step_status "$name" "running" "$pid"
  done

  # Nothing to wait for?
  if [[ ${#launched_pids[@]} -eq 0 ]]; then
    return 0
  fi

  log "Waiting for ${#launched_pids[@]} parallel steps..."
  log "Watch live: tail -f $LOG_DIR/step-03*.log  (or step-04*.log)"
  echo ""

  # Background progress reporter
  (
    while true; do
      sleep 30
      local any_running=0
      local j
      for j in "${!launched_names[@]}"; do
        local s
        s=$(get_step_status "${launched_names[$j]}" 2>/dev/null || echo "unknown")
        if [[ "$s" == "running" ]]; then
          local lines=0
          [[ -f "$LOG_DIR/${launched_names[$j]}.log" ]] && lines=$(wc -l < "$LOG_DIR/${launched_names[$j]}.log")
          echo -e "  ${DIM}[$(date +%H:%M:%S)]${NC} ${STEP_NAMES[${launched_names[$j]}]}: ${YELLOW}running${NC} ($lines lines)"
          any_running=1
        fi
      done
      [[ $any_running -eq 0 ]] && break
    done
  ) &
  local monitor_pid=$!

  # Wait for each and record result
  local failed=0
  for i in "${!launched_pids[@]}"; do
    local pid="${launched_pids[$i]}"
    local name="${launched_names[$i]}"
    local exit_code=0
    wait "$pid" || exit_code=$?

    if [[ $exit_code -eq 0 ]]; then
      set_step_status "$name" "done"
      success "${STEP_NAMES[$name]} completed"
    else
      set_step_status "$name" "failed"
      fail "${STEP_NAMES[$name]} FAILED (exit code $exit_code)"
      failed=1
    fi
  done

  # Stop the monitor
  kill "$monitor_pid" 2>/dev/null || true
  wait "$monitor_pid" 2>/dev/null || true

  echo ""
  return $failed
}

# ============================================================================
# CLI
# ============================================================================

init_state

case "${1:-run}" in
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
    local step
    for step in "${ALL_STEPS[@]}"; do
      local s
      s=$(get_step_status "$step")
      if [[ "$s" == "failed" || "$s" == "interrupted" ]]; then
        set_step_status "$step" "pending"
        log "  Reset $step → pending"
      fi
    done
    ;;&  # fall through to run
  run|"")
    ;;
  *)
    echo "Usage: $0 [--reset|--status|--retry]"
    exit 1
    ;;
esac

# Fix stale running states from crashed runs
fix_stale_running

# ============================================================================
# Show initial dashboard
# ============================================================================

show_dashboard
log "Starting PromptBook execution..."
log "State file: $STATE_FILE"
log "Logs: $LOG_DIR"
echo ""

# ============================================================================
# PROMPTS
# ============================================================================

read -r -d '' PROMPT_00 <<'PROMPT' || true
Read AGENTS.md fully. You are the Scaffold Agent.

Create a new monorepo called "bastion" using Turborepo with pnpm workspaces.

1. ROOT CONFIGURATION:
   - package.json with workspaces: ["apps/*", "packages/*"]
   - turbo.json pipeline: build, test, test:unit, test:integration, test:coverage, lint, typecheck, dev
   - tsconfig.base.json EXACTLY as AGENTS.md Section 5.1
   - .eslintrc.cjs: @typescript-eslint, import order (per 5.3), no-console (error), no-explicit-any (error)
   - .prettierrc: singleQuote: true, trailingComma: "all", printWidth: 100, semi: true
   - vitest.workspace.ts discovering all packages/apps
   - .gitignore: node_modules, dist, coverage, .env*, .turbo, *.tsbuildinfo
   - .env.example with ALL variables from AGENTS.md Section 12
   - .npmrc: auto-install-peers=true, strict-peer-dependencies=false

2. PACKAGE STUBS (each: package.json, tsconfig.json, src/index.ts, README.md, vitest.config.ts):
   packages/auth-types (@bastion/auth-types), packages/auth-core (@bastion/auth-core → depends auth-types),
   packages/auth-db (@bastion/auth-db → auth-types), packages/auth-authz (@bastion/auth-authz → auth-types),
   packages/auth-events (@bastion/auth-events → auth-types), packages/auth-observability,
   packages/auth-sdk (@bastion/auth-sdk → auth-types), packages/openapi-spec

3. APP STUBS: apps/auth-server (Fastify, depends on core/db/authz/events/observability/types), apps/admin-api (same)

4. Each package.json: "type":"module", scripts: build/test/test:unit/test:coverage/lint/typecheck.
   Each vitest.config.ts: coverage thresholds statements:95, branches:93, functions:95, lines:95.
   Trivial test in each: tests/unit/index.test.ts asserting true.

5. DOCKER — docker/docker-compose.yml:
   postgres:17-alpine (5432, user/pass/db: bastion, healthcheck: pg_isready)
   valkey/valkey:8-alpine (6379, healthcheck: valkey-cli ping)
   openfga/openfga:latest (8080, postgres backend)
   logto (svhd/logto:latest, 3001/3002, postgres backend)
   docker/docker-compose.test.yml: isolated test DBs, ephemeral volumes.
   docker/Dockerfile: multi-stage Node 22 alpine build.

6. ROOT SCRIPTS: dev, build, test, test:unit, test:integration, test:coverage, lint, lint:fix,
   format, typecheck, docker:up, docker:down, docker:test-up, docker:test-down

7. scripts/setup.sh: docker up, pnpm install, wait PG healthy, print success.

8. docs/adr/TEMPLATE.md, root README.md with project overview + architecture diagram.

After creating everything, run: pnpm install && pnpm build && pnpm typecheck && pnpm lint && pnpm test
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_01 <<'PROMPT' || true
Read AGENTS.md. You are the Core Agent on @bastion/auth-types.

1. ERROR HIERARCHY — src/errors/: BastionError base (per AGENTS.md 5.4, with toJSON excluding
   stack in production). Subclasses: AuthenticationError(401), AuthorizationError(403),
   ValidationError(400, with details field), RateLimitError(429, retryAfter field),
   TenantError(400), NotFoundError(404), ConflictError(409), InternalError(500, isOperational:false).
   Tests: instanceof, name, code, statusCode, isOperational, context serialization, toJSON.

2. RESULT TYPE — src/result.ts: Result<T,E>, ok(), err(), isOk(), isErr(), unwrap(), unwrapOr(),
   mapResult(), flatMapResult(). Tests: 100% branch coverage.

3. MODEL SCHEMAS — src/models/ (each exports schema, createSchema, updateSchema, inferred type):
   user.ts, tenant.ts, session.ts, refresh-token.ts, auth-code.ts, client-app.ts,
   credential.ts, role.ts, permission.ts, audit-log.ts.
   Tests: valid passes, missing required fails, invalid format fails, defaults applied.

4. API SCHEMAS — src/api/: auth-requests.ts, auth-responses.ts, admin-requests.ts,
   admin-responses.ts, common.ts.

5. EVENT SCHEMAS — src/events/: auth-events.ts, admin-events.ts. Discriminated union.

6. CONSTANTS — src/constants.ts: TOKEN_DEFAULTS, COOKIE_DEFAULTS (per AGENTS.md 7.4/7.5),
   MAX_LOGIN_ATTEMPTS=5, LOGIN_LOCKOUT_DURATION_MS=900000, PASSWORD_MIN_LENGTH=12,
   PASSWORD_MAX_LENGTH=128, TOTP_ISSUER='Bastion', SESSION_COOKIE_NAME='bastion_sid',
   CSRF_HEADER_NAME='x-bastion-csrf', API_VERSION='v1'.

7. BARREL — src/index.ts re-exporting everything. Target: 99%+ coverage.

After creating everything, run: pnpm --filter @bastion/auth-types test:coverage && pnpm --filter @bastion/auth-types typecheck && pnpm --filter @bastion/auth-types lint && pnpm build
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_02 <<'PROMPT' || true
Read AGENTS.md. You are the DB Agent on @bastion/auth-db.

1. CONNECTION — src/connection.ts: createDatabase(config) → Drizzle instance with pg Pool.
   healthCheck() → SELECT 1. disconnect() → pool.end(). setTenantContext(client, tenantId) →
   SET LOCAL app.tenant_id = $1 (parameterized, NEVER string interpolation).

2. SCHEMA — src/schema/ (pgTable from drizzle-orm/pg-core):
   _shared.ts, tenants.ts, users.ts, credentials.ts, sessions.ts, refresh-tokens.ts,
   auth-codes.ts, client-apps.ts, roles.ts, permissions.ts, role-permissions.ts, user-roles.ts, audit-logs.ts.

3. MIGRATIONS — drizzle/migrations/: 0001_initial_schema.sql, 0002_enable_rls.sql, 0003_performance_indexes.sql.

4. TENANT CONTEXT — src/tenant-context.ts: withTenantContext<T>(db, tenantId, fn).

5. QUERY BUILDERS — src/queries/: tenant, user, session, refresh-token, client-app, audit-log, credential, role queries.

6. SEEDS — src/seeds/dev-seed.ts.

7. drizzle.config.ts, barrel export, README.md. Target: 95%+.

After creating everything, run: pnpm --filter @bastion/auth-db test:coverage && pnpm --filter @bastion/auth-db typecheck && pnpm --filter @bastion/auth-db lint && pnpm build
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_03A <<'PROMPT' || true
Read AGENTS.md. You are the Core Agent building @bastion/auth-core token subsystem using jose v6.x.
All functions return Result<T, BastionError> for expected failures.

1. src/tokens/signing-keys.ts: generateES256KeyPair, exportPublicJWK, buildJWKS, serializeKeyPair, deserializeKeyPair.
2. src/tokens/access-token.ts: createAccessToken, verifyAccessToken. ES256, claims per spec.
3. src/tokens/refresh-token.ts: generateRefreshToken (64 bytes), hashRefreshToken, createRefreshTokenFamily, validateRefreshTokenReuse.
4. src/tokens/dpop.ts (RFC 9449): createDPoPProof, verifyDPoPProof.
5. src/tokens/id-token.ts: createIdToken (with at_hash), verifyIdToken.
6. src/tokens/token-service.ts: createTokenService factory.
7. Barrel: src/tokens/index.ts. Target: 99%+. No mocked crypto — real jose operations.

After creating everything, run: pnpm --filter @bastion/auth-core test -- tests/unit/tokens/ && pnpm --filter @bastion/auth-core typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_03B <<'PROMPT' || true
Read AGENTS.md. You are the Core Agent building password+MFA in @bastion/auth-core.

1. src/passwords/hasher.ts: hashPassword (Argon2id), verifyPassword, needsRehash.
2. src/passwords/breach-check.ts: isPasswordBreached (HIBP k-anonymity).
3. src/passwords/policy.ts: validatePasswordPolicy.
4. src/passwords/index.ts: createPasswordService factory.
5. src/mfa/totp.ts: generateTOTPSecret, verifyTOTP.
6. src/mfa/webauthn.ts: wrappers around @simplewebauthn/server.
7. src/mfa/backup-codes.ts: generateBackupCodes, verifyBackupCode.
8. src/mfa/index.ts: createMFAService factory. Target: 99%+.

After creating everything, run: pnpm --filter @bastion/auth-core test -- tests/unit/passwords/ tests/unit/mfa/ && pnpm --filter @bastion/auth-core typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_03C <<'PROMPT' || true
Read AGENTS.md. You are the Core Agent building sessions+crypto in @bastion/auth-core.

1. src/sessions/session-store.ts: createSessionStore (Valkey-backed, CRUD, maxPerUser).
2. src/sessions/session-cookie.ts: signSessionId, parseSignedSessionId, getSessionCookieOptions.
3. src/crypto/key-manager.ts: createKeyManager (ES256, AES-256-GCM encrypted storage, rotation).
4. src/crypto/random.ts: generateId, generateSecret, generateNumericCode, timingSafeCompare.
5. Barrel exports. Target: 99%+.

After creating everything, run: pnpm --filter @bastion/auth-core test -- tests/unit/sessions/ tests/unit/crypto/ && pnpm --filter @bastion/auth-core typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_03D <<'PROMPT' || true
Read AGENTS.md. You are the AuthZ Agent on @bastion/auth-authz.

1. src/models/authorization-model.json — OpenFGA model with user, organization, application, api_resource types.
2. src/client/openfga-client.ts: createAuthzClient with check, batchCheck, listObjects, listRelations, writeTuple, deleteTuple, writeModel, initializeStore.
3. src/middleware/permission-middleware.ts: requirePermission, requireAnyPermission, requireAllPermissions.
4. src/models/model-loader.ts: loadAuthorizationModel, validateModel.
5. Barrel, README. Target: 99%+.

After creating everything, run: pnpm --filter @bastion/auth-authz test:coverage && pnpm --filter @bastion/auth-authz typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_03_MERGE <<'PROMPT' || true
Read AGENTS.md. You are the Merge Agent.

1. Verify @bastion/auth-core has: src/tokens/ (3A), src/passwords/ + src/mfa/ (3B), src/sessions/ + src/crypto/ (3C). Resolve any file conflicts.
2. Create @bastion/auth-core/src/index.ts barrel exporting all modules.
3. Verify @bastion/auth-authz builds alongside auth-core.
4. Create @bastion/auth-core/README.md documenting all factories.
5. Run: pnpm test && pnpm typecheck && pnpm lint && pnpm test:coverage && pnpm build
6. FIX ANY FAILURES — zero tolerance.
7. Report total test count, pass rate, coverage per package.
PROMPT

read -r -d '' PROMPT_04A <<'PROMPT' || true
Read AGENTS.md. Ops Agent building @bastion/auth-observability.

1. src/logger.ts: createLogger (Pino, redaction, child loggers, pino-pretty in dev).
2. src/tracing.ts: initTracing (OTel NodeSDK, OTLP HTTP, auto-instrumentation).
3. src/metrics.ts: createMetrics (OTel counters, histograms, gauges).
4. src/request-context.ts: createRequestContext, Fastify plugin.
5. src/audit.ts: createAuditLogger.
6. Barrel, README. Target: 99%+.

After creating everything, run: pnpm --filter @bastion/auth-observability test:coverage && pnpm --filter @bastion/auth-observability typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_04B <<'PROMPT' || true
Read AGENTS.md. Core Agent building @bastion/auth-events.

1. src/event-bus.ts: createEventBus (Valkey Streams, XADD, XREADGROUP, XACK).
2. src/event-handler.ts: EventHandler type, createRetryHandler with exponential backoff.
3. src/event-schemas.ts: serializeEvent, deserializeEvent with validation.
4. Barrel, README. Target: 99%+.

After creating everything, run: pnpm --filter @bastion/auth-events test:coverage && pnpm --filter @bastion/auth-events typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_04_MERGE <<'PROMPT' || true
4A+4B complete. Verify both build/test. Ensure audit logger can optionally use event bus
(optional dep, not hard-coupled). Run pnpm test && pnpm typecheck && pnpm lint && pnpm build.
Fix any failures. Report test count + coverage.
PROMPT

read -r -d '' PROMPT_05 <<'PROMPT' || true
Read AGENTS.md. API Agent on @bastion/openapi-spec.

Create spec.yaml (OpenAPI 3.1.0) with all paths: Authentication, Sign In/Up, MFA, Sessions,
Admin Users/Tenants/Clients/Roles/Permissions, Health. Security schemes: bearerAuth, dpopAuth,
cookieAuth, adminAuth. Every path has operationId. Generate types, validate spec.

After creating everything, run: pnpm --filter @bastion/openapi-spec validate && pnpm --filter @bastion/openapi-spec generate && pnpm --filter @bastion/openapi-spec test
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_06 <<'PROMPT' || true
Read AGENTS.md. API Agent building @bastion/auth-server shell (no auth routes yet).

1. src/config/index.ts: Zod-validated env config.
2. PLUGINS: database.ts, valkey.ts, session.ts, auth.ts, tenant.ts, rate-limit.ts, security-headers.ts.
3. MIDDLEWARE: error-handler.ts, request-logger.ts.
4. src/routes/health.ts: GET /health, GET /health/ready.
5. src/server.ts: createApp() factory + start(). Target: 95%+.

After creating everything, run: pnpm --filter @bastion/auth-server test:coverage && pnpm --filter @bastion/auth-server typecheck && pnpm build
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_07 <<'PROMPT' || true
Read AGENTS.md. API Agent building auth routes in @bastion/auth-server.

1. src/services/auth-service.ts: signIn, signUp, exchangeAuthorizationCode, refreshTokens (with reuse detection),
   revokeToken, logout, requestPasswordReset, resetPassword, verifyEmail.
2. src/routes/auth.ts: All auth endpoints with Zod validation.
3. src/routes/sessions.ts: Session CRUD.

Integration + security tests. Target: 95%+.

After creating everything, run: pnpm --filter @bastion/auth-server test:coverage && pnpm --filter @bastion/auth-server typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_08 <<'PROMPT' || true
Read AGENTS.md. API Agent adding MFA to @bastion/auth-server.

1. src/services/mfa-service.ts: TOTP enroll/verify, WebAuthn register/authenticate, backup codes, MFA verification dispatch.
2. src/routes/mfa.ts: All MFA endpoints.
3. Update auth-service signIn for MFA challenge flow.

Tests: enrollment, sign-in with MFA, backup codes. Target: 95%+.

After creating everything, run: pnpm --filter @bastion/auth-server test:coverage && pnpm --filter @bastion/auth-server typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_09 <<'PROMPT' || true
Read AGENTS.md. API Agent building admin routes in @bastion/auth-server.

1. src/services/admin-service.ts: User/Tenant/Client/Role/Permission CRUD with OpenFGA integration.
2. src/routes/admin.ts: All admin endpoints with requirePermission middleware.

Tests: CRUD, pagination, authorization, tenant isolation. Target: 95%+.

After creating everything, run: pnpm --filter @bastion/auth-server test:coverage && pnpm --filter @bastion/auth-server typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_10 <<'PROMPT' || true
Read AGENTS.md. You are the Ops Agent creating CI/CD.

1. .github/workflows/ci.yml: lint-and-typecheck, test-unit, test-integration (with service containers), coverage-gate.
2. .github/workflows/release.yml: semantic-release + Docker build.
3. scripts/merge-coverage.sh.
4. .github/pull-request-template.md.

After creating everything, run: pnpm test && pnpm typecheck && pnpm lint && pnpm test:coverage
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_11 <<'PROMPT' || true
Read AGENTS.md. You are the Security Agent performing a hardening pass.

1. Security tests: injection, auth-bypass, session, rate-limit, information-leak, token-security.
2. Hardening: CSRF for cookie routes, body limits, URL sanitization, response sanitization.
3. docs/SECURITY-CHECKLIST.md.

After creating everything, run: pnpm --filter @bastion/auth-server test -- tests/security/ && pnpm --filter @bastion/auth-server test:coverage
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_12 <<'PROMPT' || true
Read AGENTS.md. You are the SDK Agent building @bastion/auth-sdk.

1. src/client.ts: createBastionClient with signIn, signUp, refreshTokens, revokeToken, logout, getUserInfo, verifyAccessToken.
2. src/middleware/fastify-auth.ts: bastionAuthPlugin.
3. src/middleware/express-auth.ts: bastionAuthMiddleware.
4. src/types.ts, README.md. Target: 99%+.

After creating everything, run: pnpm --filter @bastion/auth-sdk test:coverage && pnpm --filter @bastion/auth-sdk typecheck
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_13 <<'PROMPT' || true
Read AGENTS.md. You are the Test Agent creating the final integration test suite.

Create apps/auth-server/tests/integration/e2e/ with:
1. complete-auth-journey.integration.test.ts (full sign-up → sign-in → refresh → reuse detection → logout)
2. mfa-journey.integration.test.ts (TOTP enroll → sign-in with MFA → backup codes)
3. multi-tenant-isolation.integration.test.ts (RLS, cross-tenant blocked)
4. admin-management.integration.test.ts (CRUD, authorization, audit)
5. client-configuration.integration.test.ts (dynamic client settings)
6. error-handling.integration.test.ts (400/404/413/429/500)

After creating everything, run: pnpm --filter @bastion/auth-server test:integration
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_14 <<'PROMPT' || true
Read AGENTS.md. You are the Docs Agent finalizing documentation.

1. ROOT README.md (complete rewrite).
2. ADRs (0001-0006).
3. docs/DEPLOYMENT.md.
4. docs/SECURITY-MODEL.md.
5. FINAL VALIDATION: pnpm install && pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm test:coverage
6. CHANGELOG.md (v1.0.0-alpha).

Fix any issues until all validation commands pass.
PROMPT

# ============================================================================
# EXECUTION — dependency-driven, skips done, stops on failure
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

run_step_if_ready "step-00-scaffold" "$PROMPT_00"
run_step_if_ready "step-01-types" "$PROMPT_01"
run_step_if_ready "step-02-database" "$PROMPT_02"

# Step 3: Parallel
if deps_met "step-03a-tokens"; then
  log "Starting Step 3: Parallel Core Packages (3A, 3B, 3C, 3D)"
  run_parallel \
    "step-03a-tokens" "$PROMPT_03A" \
    "step-03b-passwords-mfa" "$PROMPT_03B" \
    "step-03c-sessions-crypto" "$PROMPT_03C" \
    "step-03d-authz" "$PROMPT_03D" || {
    fail "Stopping: one or more parallel steps in Step 3 failed."
    show_dashboard
    exit 1
  }
fi

run_step_if_ready "step-03-merge" "$PROMPT_03_MERGE"

# Step 4: Parallel
if deps_met "step-04a-observability"; then
  log "Starting Step 4: Parallel Observability + Event Bus"
  run_parallel \
    "step-04a-observability" "$PROMPT_04A" \
    "step-04b-events" "$PROMPT_04B" || {
    fail "Stopping: one or more parallel steps in Step 4 failed."
    show_dashboard
    exit 1
  }
fi

run_step_if_ready "step-04-merge" "$PROMPT_04_MERGE"
run_step_if_ready "step-05-openapi" "$PROMPT_05"
run_step_if_ready "step-06-server-shell" "$PROMPT_06"
run_step_if_ready "step-07-auth-routes" "$PROMPT_07"
run_step_if_ready "step-08-mfa-routes" "$PROMPT_08"
run_step_if_ready "step-09-admin-routes" "$PROMPT_09"
run_step_if_ready "step-10-ci-cd" "$PROMPT_10"
run_step_if_ready "step-11-security" "$PROMPT_11"
run_step_if_ready "step-12-sdk" "$PROMPT_12"
run_step_if_ready "step-13-e2e-tests" "$PROMPT_13"
run_step_if_ready "step-14-docs-release" "$PROMPT_14"

# ============================================================================
# DONE
# ============================================================================

rm -f "$PID_FILE"
echo ""
show_dashboard
success "PromptBook execution complete!"

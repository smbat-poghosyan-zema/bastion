#!/usr/bin/env bash
set -uo pipefail

# ============================================================================
# Bastion Social Auth PromptBook Runner
#
# Verifies pre-generated social sign-in code (Steps 1-7) and runs browser
# tests (Steps 8-12) from PromptBook-SocialAuth.md.
#
# Features:
#   - Persistent state: tracks done/running/failed/pending per step
#   - Resumable: re-run the script and it skips completed steps
#   - --verify-only: run only Steps 1-7 (verify+fix)
#   - --tests-only: run only Steps 8-12 (requires running services)
#   - --step N: run a single step
#   - Process cleanup: SIGINT/SIGTERM kills child Claude processes
#
# Usage:
#   ./scripts/run-promptbook-social-auth.sh               # Run all steps
#   ./scripts/run-promptbook-social-auth.sh --verify-only  # Verify steps only
#   ./scripts/run-promptbook-social-auth.sh --tests-only   # Test steps only
#   ./scripts/run-promptbook-social-auth.sh --step 3       # Single step
#   ./scripts/run-promptbook-social-auth.sh --reset        # Wipe state
#   ./scripts/run-promptbook-social-auth.sh --status       # Show status
#   ./scripts/run-promptbook-social-auth.sh --retry        # Retry failed
# ============================================================================

BASTION_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STATE_FILE="$BASTION_DIR/.promptbook-social-auth-state.json"
LOG_DIR="$BASTION_DIR/logs/promptbook-social-auth"
PID_FILE="$BASTION_DIR/.promptbook-social-auth-pids"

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
  "social-step-01-auth-types"
  "social-step-02-auth-db"
  "social-step-03-auth-core"
  "social-step-04-auth-server"
  "social-step-05-ui-button"
  "social-step-06-ui-settings"
  "social-step-07-adr-openapi"
  "social-step-08-test-button"
  "social-step-09-test-tabs"
  "social-step-10-test-accounts"
  "social-step-11-test-api"
  "social-step-12-test-regression"
)

VERIFY_STEPS=(
  "social-step-01-auth-types"
  "social-step-02-auth-db"
  "social-step-03-auth-core"
  "social-step-04-auth-server"
  "social-step-05-ui-button"
  "social-step-06-ui-settings"
  "social-step-07-adr-openapi"
)

TEST_STEPS=(
  "social-step-08-test-button"
  "social-step-09-test-tabs"
  "social-step-10-test-accounts"
  "social-step-11-test-api"
  "social-step-12-test-regression"
)

declare -A STEP_NAMES=(
  ["social-step-01-auth-types"]="Step 1: Verify Auth-Types Schemas"
  ["social-step-02-auth-db"]="Step 2: Verify Auth-DB Table & Queries"
  ["social-step-03-auth-core"]="Step 3: Verify OIDC Client & State Manager"
  ["social-step-04-auth-server"]="Step 4: Verify Social Auth Service & Routes"
  ["social-step-05-ui-button"]="Step 5: Verify Social Sign-In Button & Callback"
  ["social-step-06-ui-settings"]="Step 6: Verify Account Linking Settings Page"
  ["social-step-07-adr-openapi"]="Step 7: Verify ADR, OpenAPI & Full Regression"
  ["social-step-08-test-button"]="Step 8: Test — Google Button on Sign-In"
  ["social-step-09-test-tabs"]="Step 9: Test — Settings Tab Navigation"
  ["social-step-10-test-accounts"]="Step 10: Test — Connected Accounts Page"
  ["social-step-11-test-api"]="Step 11: Test — Social Auth API Endpoints"
  ["social-step-12-test-regression"]="Step 12: Test — Full Social Auth Regression"
)

# Sequential dependencies
declare -A STEP_DEPS=(
  ["social-step-01-auth-types"]=""
  ["social-step-02-auth-db"]="social-step-01-auth-types"
  ["social-step-03-auth-core"]="social-step-02-auth-db"
  ["social-step-04-auth-server"]="social-step-03-auth-core"
  ["social-step-05-ui-button"]="social-step-04-auth-server"
  ["social-step-06-ui-settings"]="social-step-05-ui-button"
  ["social-step-07-adr-openapi"]="social-step-06-ui-settings"
  ["social-step-08-test-button"]="social-step-07-adr-openapi"
  ["social-step-09-test-tabs"]="social-step-08-test-button"
  ["social-step-10-test-accounts"]="social-step-09-test-tabs"
  ["social-step-11-test-api"]="social-step-10-test-accounts"
  ["social-step-12-test-regression"]="social-step-11-test-api"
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
  echo -e "${BOLD}========== Bastion Social Auth PromptBook ==========${NC}"
  echo ""

  local done_count=0 running_count=0 failed_count=0 pending_count=0

  echo -e "  ${BOLD}--- Verify & Fix ---${NC}"
  for step in "${VERIFY_STEPS[@]}"; do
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

TASK: Verify the social auth type definitions in @bastion/auth-types are correct
and complete. Code was pre-generated — check it, fix bugs, and add missing tests.

VERIFY:
1. Read packages/auth-types/src/models/federated-identity.ts:
   - SUPPORTED_SOCIAL_PROVIDERS should be ['google'] as const
   - socialProviderSchema: z.enum(SUPPORTED_SOCIAL_PROVIDERS)
   - federatedIdentitySchema: id (uuid), userId (uuid), tenantId (uuid),
     provider (socialProviderSchema), providerSubjectId (string 1-255),
     providerEmail (email nullable), providerDisplayName (string nullable),
     providerAvatarUrl (url nullable), metadata (record default {}),
     lastUsedAt (date nullable), createdAt, updatedAt
   - createFederatedIdentitySchema, updateFederatedIdentitySchema derived properly
   - Type exports: SocialProvider, FederatedIdentity, CreateFederatedIdentity, etc.

2. Read packages/auth-types/src/api/social-requests.ts:
   - socialAuthorizeRequestSchema: { provider, redirectUri? }
   - socialCallbackQuerySchema: { code, state }
   - socialExchangeTicketRequestSchema: { ticket min(1) }
   - socialAuthorizeResponseSchema: { redirectUrl: url }
   - linkedSocialAccountSchema: { id, provider, providerEmail nullable, createdAt, lastUsedAt nullable }
   - linkedAccountsResponseSchema: { accounts: array }
   - All types exported

3. Read packages/auth-types/src/constants.ts:
   - OAUTH_STATE_TTL_SECONDS = 600
   - SOCIAL_AUTH_TICKET_TTL_SECONDS = 300

4. Verify barrel exports in models/index.ts, api/index.ts, src/index.ts.

FIX: If any schema is missing, malformed, or not exported, fix it.

5. Add/verify tests:
   - socialProviderSchema accepts "google", rejects "facebook"
   - socialAuthorizeRequestSchema validates correctly
   - linkedSocialAccountSchema handles nullable providerEmail
   - federatedIdentitySchema validates all required fields

VALIDATION:
pnpm --filter @bastion/auth-types test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_02 <<'PROMPT' || true
Read AGENTS.md fully. You are the DB Agent.

TASK: Verify the federated_identities table schema, queries, and migration are correct.

VERIFY:
1. Read packages/auth-db/src/schema/federated-identities.ts:
   - socialProviderEnum with ['google']
   - federatedIdentities pgTable with: id (uuid pk), userId (FK users), tenantId (FK tenants cascade),
     provider (enum), providerSubjectId (varchar 255), providerEmail (varchar 255 nullable),
     providerDisplayName (varchar 255 nullable), providerAvatarUrl (varchar 2048 nullable),
     metadata (jsonb default {}), lastUsedAt (timestamp nullable), ...timestamps()
   - Unique index on (tenantId, provider, providerSubjectId)
   - Index on (tenantId, providerEmail)
   - Index on (userId)

2. Read packages/auth-db/src/queries/federated-identity-queries.ts:
   - findByProviderSubject, findByEmail, findByUser, insert, update, delete
   - All use Drizzle ORM, all have JSDoc

3. Read packages/auth-db/drizzle/migrations/0004_add_federated_identities.sql:
   - CREATE TABLE, indexes, RLS policies

4. Verify barrel exports.

FIX: Missing columns, wrong FKs, missing indexes, broken queries.

5. Add/verify tests for schema exports and query function signatures.

VALIDATION:
pnpm --filter @bastion/auth-db test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_03 <<'PROMPT' || true
Read AGENTS.md fully. You are the Core Agent.

TASK: Verify the OIDC client and OAuth state manager implementations.

VERIFY:
1. Read packages/auth-core/src/oauth/oidc-client.ts:
   - OIDCClientConfig: { issuerUrl, clientId, clientSecret, redirectUri }
   - OIDCClient interface: buildAuthorizationUrl(provider, codeVerifier, state, nonce),
     exchangeCode(redirectUri, codeVerifier)
   - Uses openid-client v6.x (discovery(), buildAuthorizationUrl(), authorizationCodeGrant())
   - Lazy discovery, PKCE S256, direct_sign_in parameter
   - Correct import ordering

2. Read packages/auth-core/src/oauth/state-manager.ts:
   - OAuthStateManagerConfig: { valkey, keyPrefix, ttlSeconds }
   - OAuthState: { codeVerifier, nonce, provider, tenantId, redirectUri? }
   - storeState(state) → stateKey, consumeState(stateKey) → state|null
   - Uses GETDEL for atomic single-use consumption
   - Key format: {prefix}oauth-state:{uuid}

3. Verify barrel exports.

FIX: openid-client v6 API issues, PKCE, GETDEL usage, error handling.

4. Add/verify tests:
   - State manager: store/consume round-trip, null for missing key, single-use
   - OIDC client: buildAuthorizationUrl params, discovery failure handling

VALIDATION:
pnpm --filter @bastion/auth-core test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_04 <<'PROMPT' || true
Read AGENTS.md fully. You are the API Agent.

TASK: Verify the auth-server social auth service, routes, and configuration.

VERIFY:
1. Read apps/auth-server/src/config/index.ts:
   - rawEnvSchema has SOCIAL_AUTH_CALLBACK_URL, SOCIAL_AUTH_UI_REDIRECT_URL, SOCIAL_AUTH_ENABLED
   - AppConfig has socialAuth: { enabled, callbackUrl, uiRedirectUrl }

2. Read apps/auth-server/src/services/social-auth-service.ts:
   - SocialAuthServiceDeps, SocialAuthService interface, createSocialAuthService factory
   - initiateAuthorize: PKCE, nonce, state storage, Logto URL with direct_sign_in
   - handleCallback: consume state (GETDEL), exchange code, find/create/link user, ticket storage
   - exchangeTicket: GETDEL ticket, return tokens
   - listLinkedAccounts, unlinkAccount (ownership check, alternative auth check)

3. Read apps/auth-server/src/routes/social-auth.ts:
   - 5 routes: authorize (POST), callback (GET), exchange-ticket (POST),
     accounts (GET authenticated), accounts/:id (DELETE authenticated)
   - reply.redirect() does NOT pass status code as first arg

4. Read apps/auth-server/src/server.ts:
   - socialAuthService wired in resolveServices when enabled + valkey exists

5. Check .env.example.

FIX: Redirect issues, unused imports, Zod validation, error handling.

6. Verify all tests pass:
   - tests/unit/services/social-auth-service.test.ts
   - tests/unit/routes/social-auth.test.ts
   - tests/security/social-auth-security.test.ts

VALIDATION:
pnpm --filter @bastion/auth-server test && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_05 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent.

TASK: Verify the bastion-ui social sign-in components and callback page.

VERIFY:
1. Read apps/bastion-ui/src/components/forms/social-sign-in-button.tsx:
   - Google SVG icon, loading state, calls socialAuthorize, redirects browser
   - Import ordering: external, type imports, local imports

2. Read apps/bastion-ui/src/pages/auth/social-callback.tsx:
   - Reads ticket from URL params, exchangedRef prevents double-execution
   - Calls completeSocialSignIn, navigates to dashboard

3. Read apps/bastion-ui/src/services/auth-api.ts:
   - 4 social methods: socialAuthorize, exchangeSocialTicket, listSocialAccounts, unlinkSocialAccount

4. Read apps/bastion-ui/src/stores/auth-store.ts:
   - completeSocialSignIn action

5. Read apps/bastion-ui/src/components/forms/sign-in-form.tsx:
   - "or continue with" divider + SocialSignInButton

6. Read apps/bastion-ui/src/app.tsx:
   - /auth/social/complete route

7. Read apps/bastion-ui/src/tests/mocks/handlers.ts:
   - Social auth mock handlers inside handlers array

FIX: Import ordering, missing error handling, type issues.

8. Verify tests pass:
   - tests/unit/components/social-sign-in-button.test.tsx
   - tests/unit/pages/social-callback.test.tsx

VALIDATION:
pnpm --filter @bastion/bastion-ui test && pnpm --filter @bastion/bastion-ui build && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_06 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent.

TASK: Verify the account linking settings page and settings navigation.

VERIFY:
1. Read apps/bastion-ui/src/pages/admin/settings/social-accounts.tsx:
   - useQuery fetches listSocialAccounts, displays linked/available providers
   - ConfirmDialog for disconnect, handleConnect for new link

2. Read apps/bastion-ui/src/components/layout/settings-layout.tsx:
   - Tab navigation: MFA + Connected Accounts, NavLink with active styling

3. Read apps/bastion-ui/src/app.tsx:
   - Settings routes nested under SettingsLayout
   - /admin/settings redirects to /admin/settings/mfa

4. Read apps/bastion-ui/src/components/layout/sidebar.tsx:
   - Settings nav item points to /admin/settings

FIX: Styling, routing, missing error handling.

5. Verify tests pass:
   - tests/unit/pages/social-accounts.test.tsx

VALIDATION:
pnpm --filter @bastion/bastion-ui test && pnpm --filter @bastion/bastion-ui build && pnpm typecheck && pnpm lint
Fix any issues until all commands pass.
PROMPT

read -r -d '' PROMPT_07 <<'PROMPT' || true
Read AGENTS.md fully. You are the Ops Agent.

TASK: Verify documentation and run full monorepo validation.

VERIFY:
1. Read docs/adr/0007-social-sign-in-via-logto.md:
   - Status: Accepted. Context, Decision (Logto broker), Consequences.

2. Read packages/openapi-spec/spec.yaml:
   - "Social Auth" tag, 5 paths, 6 schemas matching auth-types Zod schemas.

FIX: Missing endpoints, wrong response codes, mismatched schemas.

3. Full validation:
pnpm test
pnpm typecheck
pnpm lint
pnpm build

All must pass. Report total test count.

DONE WHEN: All tests pass, zero type errors, zero lint errors.
PROMPT

read -r -d '' PROMPT_08 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: The sign-in page shows a Google social sign-in button below the password form.

STEPS:
1. Navigate to http://localhost:5173/sign-in
   → VERIFY: Sign-in form visible with email and password fields

2. Below the form:
   → VERIFY: "or continue with" divider visible
   → VERIFY: "Continue with Google" button visible with Google icon
   → VERIFY: Button is not disabled

3. Take a screenshot

4. Check HTML:
   → VERIFY: Button has data-testid="social-sign-in-google"
   → VERIFY: Button has type="button"

IF ANY STEP FAILS:
1. Screenshot + describe
2. Read sign-in-form.tsx and social-sign-in-button.tsx
3. Fix rendering issues
4. Run: pnpm --filter @bastion/bastion-ui build && pnpm lint
5. Re-test

DONE WHEN: Sign-in page shows Google button with proper styling.
PROMPT

read -r -d '' PROMPT_09 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Settings page has tab navigation between MFA and Connected Accounts.

PRECONDITION: Sign in first.

STEPS:
1. Sign in → VERIFY: Dashboard loads

2. Click "Settings" in sidebar
   → VERIFY: Redirected to /admin/settings/mfa
   → VERIFY: Tab navigation visible: "MFA" and "Connected Accounts"
   → VERIFY: "MFA" tab is active

3. Click "Connected Accounts" tab
   → VERIFY: URL = /admin/settings/social
   → VERIFY: "Connected Accounts" tab active
   → VERIFY: Page shows heading + content

4. Click "MFA" tab
   → VERIFY: URL = /admin/settings/mfa
   → VERIFY: MFA settings loads

5. Navigate to /admin/settings
   → VERIFY: Redirects to /admin/settings/mfa

IF ANY STEP FAILS: screenshot, check settings-layout.tsx and app.tsx, fix, re-test.
DONE WHEN: Settings tabs navigate correctly.
PROMPT

read -r -d '' PROMPT_10 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Connected Accounts page displays correctly.

PRECONDITION: Signed in.

STEPS:
1. Navigate to /admin/settings/social
   → VERIFY: Page loads, "Connected Accounts" heading visible

2. Check content (one of these states):
   STATE A (no accounts linked):
   → VERIFY: "Available providers" card shown
   → VERIFY: "Connect Google account" button visible (data-testid="connect-google")

   STATE B (Google linked):
   → VERIFY: Google entry with icon, email, "Connected" badge
   → VERIFY: "Disconnect" button visible (data-testid="unlink-google")

3. If STATE A: click "Connect Google account"
   → VERIFY: Browser attempts redirect (API call works)

4. If STATE B: click "Disconnect"
   → VERIFY: Confirmation dialog: "Disconnect Google?"
   → Click Cancel to dismiss

IF ANY STEP FAILS: screenshot, check social-accounts.tsx and social-auth routes, fix, re-test.
DONE WHEN: Connected Accounts page displays correct content.
PROMPT

read -r -d '' PROMPT_11 <<'PROMPT' || true
You are the QA Agent. Use your browser tool AND command-line curl to test API endpoints.
Base URL: http://localhost:3000

Read AGENTS.md before starting.

TEST CASE: All 5 social auth API endpoints respond correctly.

STEPS:
1. POST /api/v1/auth/social/authorize with {"provider":"google"} + x-tenant-id header
   → VERIFY: 200 with { "redirectUrl": "https://..." }

2. POST /api/v1/auth/social/authorize with {"provider":"facebook"}
   → VERIFY: 400 (invalid provider)

3. POST /api/v1/auth/social/exchange-ticket with {"ticket":"nonexistent"}
   → VERIFY: 401

4. GET /api/v1/auth/social/accounts with Bearer token
   → VERIFY: 200 with { "accounts": [...] }

5. GET /api/v1/auth/social/accounts without auth
   → VERIFY: 401

NOTE: Step 1 needs Logto running. If not, route should still exist (not 404).

IF ANY STEP FAILS: check route registration, service config, fix, restart, re-test.
DONE WHEN: All endpoints respond with correct status codes.
PROMPT

read -r -d '' PROMPT_12 <<'PROMPT' || true
You are the QA Agent. Use your browser tool to test the Bastion UI.
Base URL: http://localhost:5173

Read AGENTS.md before starting.

TEST CASE: Full social auth UI regression.

STEPS:
1. Navigate to /sign-in
   → VERIFY: Form + "Continue with Google" button + "or continue with" divider

2. Sign in with existing account → VERIFY: Dashboard loads

3. Click "Settings" in sidebar → VERIFY: Settings with MFA/Connected Accounts tabs

4. Click "Connected Accounts" tab → VERIFY: /admin/settings/social, page loads

5. Check content → VERIFY: Connect button or linked account card, no errors

6. If Connect button: click it → VERIFY: Redirect attempt (API call succeeds)
   Navigate back to /admin/settings/social

7. Click MFA tab → VERIFY: MFA settings loads

8. Click Connected Accounts tab → VERIFY: Page loads correctly

9. Sign out → VERIFY: /sign-in, Google button visible, cannot access /admin/settings/social

10. Sign back in → VERIFY: Dashboard, Settings → Connected Accounts still works

IF ANY STEP FAILS: screenshot, check logs, fix, restart, resume from failed step.
DONE WHEN: All 10 steps pass. Social auth UI integration verified.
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
    --verify-only)
      RUN_MODE="verify"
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
      echo "Usage: $0 [--reset|--status|--retry|--verify-only|--tests-only|--step N]"
      exit 1
      ;;
  esac
  shift
done

fix_stale_running
show_dashboard
log "Starting Social Auth PromptBook execution (mode: $RUN_MODE)..."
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
  [1]="social-step-01-auth-types"
  [2]="social-step-02-auth-db"
  [3]="social-step-03-auth-core"
  [4]="social-step-04-auth-server"
  [5]="social-step-05-ui-button"
  [6]="social-step-06-ui-settings"
  [7]="social-step-07-adr-openapi"
  [8]="social-step-08-test-button"
  [9]="social-step-09-test-tabs"
  [10]="social-step-10-test-accounts"
  [11]="social-step-11-test-api"
  [12]="social-step-12-test-regression"
)

declare -A STEP_PROMPT_MAP=(
  ["social-step-01-auth-types"]="$PROMPT_01"
  ["social-step-02-auth-db"]="$PROMPT_02"
  ["social-step-03-auth-core"]="$PROMPT_03"
  ["social-step-04-auth-server"]="$PROMPT_04"
  ["social-step-05-ui-button"]="$PROMPT_05"
  ["social-step-06-ui-settings"]="$PROMPT_06"
  ["social-step-07-adr-openapi"]="$PROMPT_07"
  ["social-step-08-test-button"]="$PROMPT_08"
  ["social-step-09-test-tabs"]="$PROMPT_09"
  ["social-step-10-test-accounts"]="$PROMPT_10"
  ["social-step-11-test-api"]="$PROMPT_11"
  ["social-step-12-test-regression"]="$PROMPT_12"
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
      fail "Invalid step number: $SINGLE_STEP (valid: 1-12)"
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

  verify)
    for step in "${VERIFY_STEPS[@]}"; do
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
    # Run verify+fix steps
    for step in "${VERIFY_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done

    # Check services before test steps
    log "Verify steps complete. Checking services for browser tests..."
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
success "Social Auth PromptBook execution complete!"

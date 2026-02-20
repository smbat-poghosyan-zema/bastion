#!/usr/bin/env bash
set -uo pipefail

# ============================================================================
# Bastion Arctic Migration PromptBook Runner
#
# Migrates social sign-in from Logto (OIDC broker) to Arctic (direct OAuth).
# Steps 1-7: Sequential code migration prompts.
# Step 8: Full regression validation.
#
# Features:
#   - Persistent state: tracks done/running/failed/pending per step
#   - Resumable: re-run the script and it skips completed steps
#   - --migrate-only: run only Steps 1-7
#   - --regression-only: run only Step 8
#   - --step N: run a single step
#   - Process cleanup: SIGINT/SIGTERM kills child Claude processes
#
# Usage:
#   ./scripts/run-promptbook-arctic.sh                  # Run all steps
#   ./scripts/run-promptbook-arctic.sh --migrate-only   # Migration steps only
#   ./scripts/run-promptbook-arctic.sh --regression-only # Regression only
#   ./scripts/run-promptbook-arctic.sh --step 3         # Single step
#   ./scripts/run-promptbook-arctic.sh --reset          # Wipe state
#   ./scripts/run-promptbook-arctic.sh --status         # Show status
#   ./scripts/run-promptbook-arctic.sh --retry          # Retry failed
# ============================================================================

BASTION_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STATE_FILE="$BASTION_DIR/.promptbook-arctic-state.json"
LOG_DIR="$BASTION_DIR/logs/promptbook-arctic"
PID_FILE="$BASTION_DIR/.promptbook-arctic-pids"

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
  "arctic-step-01-deps"
  "arctic-step-02-provider"
  "arctic-step-03-config"
  "arctic-step-04-tests"
  "arctic-step-05-infra"
  "arctic-step-06-docs"
  "arctic-step-07-ui"
  "arctic-step-08-regression"
)

MIGRATE_STEPS=(
  "arctic-step-01-deps"
  "arctic-step-02-provider"
  "arctic-step-03-config"
  "arctic-step-04-tests"
  "arctic-step-05-infra"
  "arctic-step-06-docs"
  "arctic-step-07-ui"
)

REGRESSION_STEPS=(
  "arctic-step-08-regression"
)

declare -A STEP_NAMES=(
  ["arctic-step-01-deps"]="Step 1: Install Arctic, Remove openid-client"
  ["arctic-step-02-provider"]="Step 2: Replace OIDC Client with Arctic Provider"
  ["arctic-step-03-config"]="Step 3: Update Config, Wiring & Service"
  ["arctic-step-04-tests"]="Step 4: Rewrite Tests"
  ["arctic-step-05-infra"]="Step 5: Remove Logto from Infrastructure"
  ["arctic-step-06-docs"]="Step 6: Update Documentation"
  ["arctic-step-07-ui"]="Step 7: UI Cleanup"
  ["arctic-step-08-regression"]="Step 8: Full Regression & Verification"
)

# Sequential dependencies — each step depends on the previous
declare -A STEP_DEPS=(
  ["arctic-step-01-deps"]=""
  ["arctic-step-02-provider"]="arctic-step-01-deps"
  ["arctic-step-03-config"]="arctic-step-02-provider"
  ["arctic-step-04-tests"]="arctic-step-03-config"
  ["arctic-step-05-infra"]="arctic-step-04-tests"
  ["arctic-step-06-docs"]="arctic-step-05-infra"
  ["arctic-step-07-ui"]="arctic-step-06-docs"
  ["arctic-step-08-regression"]="arctic-step-07-ui"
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
  echo -e "${BOLD}========== Bastion Arctic Migration PromptBook ==========${NC}"
  echo -e "${DIM}  Logto → Arctic: Direct OAuth for Social Sign-In${NC}"
  echo ""

  local done_count=0 running_count=0 failed_count=0 pending_count=0

  echo -e "  ${BOLD}--- Migration ---${NC}"
  for step in "${MIGRATE_STEPS[@]}"; do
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
    printf "  %-52s %b\n" "${STEP_NAMES[$step]}" "$icon"
  done

  echo ""
  echo -e "  ${BOLD}--- Regression ---${NC}"
  for step in "${REGRESSION_STEPS[@]}"; do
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
    printf "  %-52s %b\n" "${STEP_NAMES[$step]}" "$icon"
  done

  echo ""
  echo -e "  ${GREEN}Done: $done_count${NC}  ${YELLOW}Running: $running_count${NC}  ${RED}Failed/Int: $failed_count${NC}  ${DIM}Pending: $pending_count${NC}  Total: ${#ALL_STEPS[@]}"
  echo -e "${BOLD}=========================================================${NC}"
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
    --model sonnet --max-turns 50 \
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

TASK: Replace the openid-client npm dependency with arctic and update dependency governance docs.

1. Update packages/auth-core/package.json:
   - Remove "openid-client" from dependencies
   - Add "arctic" (latest stable v3.x) to dependencies
   - Run: cd packages/auth-core && pnpm install

2. Update AGENTS.md Section 13.1 (Approved Dependencies — Runtime):
   - Remove the line mentioning `openid-client`
   - Add `arctic` with a brief note: "Arctic (direct OAuth provider integration)"
   - In the project identity table at the top, change:
     - **OIDC Client** row: from "openid-client v6.x (by @panva)" to "Arctic v3.x (direct OAuth)"
     - **IdP** row: from "Logto (self-hosted, OSS)" to "Direct OAuth via Arctic (no external IdP)"

3. Update CLAUDE.md in the same way if it has matching sections:
   - Same dependency list and identity table changes as AGENTS.md
   - Search for any Logto-specific instructions and remove/update them

4. Do NOT modify any source code yet — only package.json and documentation files.

VALIDATION:
pnpm install && pnpm typecheck
If typecheck fails because source files still import openid-client, that's EXPECTED at this step.
Just verify pnpm install succeeds and the arctic package is in node_modules.
PROMPT

read -r -d '' PROMPT_02 <<'PROMPT' || true
Read AGENTS.md fully. You are the Core Agent.

TASK: Replace the Logto OIDC client implementation with an Arctic-based social provider adapter.

IMPORTANT: The OIDCClient interface is used by social-auth-service.ts. Keep the same interface
shape so downstream code compiles without changes in this step.

1. DELETE packages/auth-core/src/oauth/oidc-client.ts

2. CREATE packages/auth-core/src/oauth/social-provider.ts with:

   a. Keep these EXACT interfaces (same names, same shapes — downstream depends on them):
      - OIDCClientConfig → rename to SocialProviderConfig:
        { clientId: string, clientSecret: string, callbackUrl: string }
        (Remove issuerUrl — no longer needed)
      - OIDCUserInfo (keep as-is: sub, email, emailVerified, name, picture, rawProfile)
      - AuthorizationUrlParams: REMOVE the `directSignIn` field (Logto-specific).
        Keep: codeVerifier, state, nonce, scopes
      - CodeExchangeResult (keep as-is: userInfo, providerAccessToken)
      - OIDCClient → rename to SocialProviderClient, but ALSO export a type alias:
        `export type OIDCClient = SocialProviderClient;` (for backward compat)
        Methods: buildAuthorizationUrl(params) → Result<string, InternalError>
                 exchangeCode(callbackUrl, codeVerifier, state, nonce) → Result<CodeExchangeResult, InternalError>

   b. Factory function: createSocialProvider(config: SocialProviderConfig): SocialProviderClient
      - Internally create: const google = new Google(config.clientId, config.clientSecret, config.callbackUrl)
      - buildAuthorizationUrl:
        * Use google.createAuthorizationURL(state, codeVerifier, scopes)
          where scopes = ["openid", "profile", "email", ...(params.scopes ?? [])]
        * Return the URL string wrapped in ok()
        * Catch errors → err(new InternalError(..., 'SOCIAL_AUTH_URL_FAILED'))
      - exchangeCode:
        * Parse the callbackUrl to extract the `code` query parameter
        * Use arctic's validateAuthorizationCode: google.validateAuthorizationCode(code, codeVerifier)
        * This returns tokens including an idToken
        * Decode the ID token (use jose decodeJwt — NOT verify, Google's certs are not needed
          since we just received it directly over HTTPS from Google's token endpoint)
        * Extract claims: sub, email, email_verified, name, picture
        * Also fetch Google userinfo endpoint if needed:
          GET https://openidconnect.googleapis.com/v1/userinfo with Authorization: Bearer <accessToken>
        * Build OIDCUserInfo from the combined claims
        * Return ok({ userInfo, providerAccessToken: tokens.accessToken() })
        * Catch errors → err(new InternalError(..., 'SOCIAL_CODE_EXCHANGE_FAILED'))

   c. Also export a type alias for backward compatibility:
      export type OIDCClientConfig = SocialProviderConfig;
      export { createSocialProvider as createOIDCClient };

   d. PKCE + state helper functions — rewrite WITHOUT openid-client:
      - generatePKCECodeVerifier(): use arctic's generateCodeVerifier() function
      - generateOAuthState(): use arctic's generateState() function
      - generateOAuthNonce(): use node:crypto randomBytes(32).toString('base64url')
      Export all three.

3. UPDATE packages/auth-core/src/oauth/index.ts:
   - Change imports from './oidc-client.js' to './social-provider.js'
   - Export all the same names plus the new ones (SocialProviderConfig, SocialProviderClient)
   - Keep backward-compat aliases (OIDCClient, OIDCClientConfig, createOIDCClient)

4. UPDATE packages/auth-core/src/index.ts if needed to re-export from oauth/index.

5. Verify the arctic API by reading node_modules/arctic or its types:
   - import { Google, generateCodeVerifier, generateState } from "arctic";
   - Google constructor: new Google(clientId, clientSecret, redirectURI)
   - google.createAuthorizationURL(state, codeVerifier, scopes): URL
   - google.validateAuthorizationCode(code, codeVerifier): Promise<OAuth2Tokens>
   - OAuth2Tokens has: accessToken(), idToken(), refreshToken() etc.

CONSTRAINTS:
- Use jose's decodeJwt (NOT jose's jwtVerify) for the Google ID token. We trust the
  token because it came directly from Google's token endpoint over TLS.
  Import: import { decodeJwt } from 'jose';
- Do NOT use any openid-client imports anywhere
- All functions must have JSDoc comments with @param, @returns, @throws
- Use Result<T, E> pattern (ok/err from @bastion/auth-types)
- Handle errors gracefully: wrap all Arctic calls in try/catch

VALIDATION:
pnpm --filter @bastion/auth-core typecheck && pnpm --filter @bastion/auth-core lint
Fix any type errors. Tests will be updated in Step 4.
PROMPT

read -r -d '' PROMPT_03 <<'PROMPT' || true
Read AGENTS.md fully. You are the API Agent.

TASK: Update auth-server to use the Arctic social provider adapter instead of Logto OIDC client.

1. UPDATE apps/auth-server/src/config/index.ts:

   a. In rawEnvSchema: REMOVE these 4 fields:
      - LOGTO_ENDPOINT
      - LOGTO_APP_ID
      - LOGTO_APP_SECRET
      - LOGTO_MANAGEMENT_API_RESOURCE

   b. In rawEnvSchema: ADD these 2 fields (only required when SOCIAL_AUTH_ENABLED is true):
      - GOOGLE_CLIENT_ID: z.string().trim().min(1).default('')
      - GOOGLE_CLIENT_SECRET: z.string().trim().min(1).default('')
      Add a superRefine: if SOCIAL_AUTH_ENABLED is true, GOOGLE_CLIENT_ID and
      GOOGLE_CLIENT_SECRET must be non-empty (add validation issue if empty).

   c. In AppConfig interface: REMOVE the `logto` section entirely:
      readonly logto: { endpoint, appId, appSecret, managementApiResource }

   d. In AppConfig interface: ADD under socialAuth:
      readonly socialAuth: {
        readonly enabled: boolean;
        readonly callbackUrl: string;
        readonly uiRedirectUrl: string;
        readonly google: {
          readonly clientId: string;
          readonly clientSecret: string;
        };
      };

   e. In toAppConfig(): REMOVE the `logto: { ... }` mapping.
      UPDATE `socialAuth` to include:
      google: {
        clientId: raw.GOOGLE_CLIENT_ID,
        clientSecret: raw.GOOGLE_CLIENT_SECRET,
      },

2. UPDATE apps/auth-server/src/server.ts — in resolveServices():

   a. REMOVE: const oidcClient = createOIDCClient({ issuerUrl: ..., clientId: config.logto.appId, ... })

   b. REPLACE with:
      const { createSocialProvider, createOAuthStateManager } = await import('@bastion/auth-core');
      const socialProvider = createSocialProvider({
        clientId: config.socialAuth.google.clientId,
        clientSecret: config.socialAuth.google.clientSecret,
        callbackUrl: config.socialAuth.callbackUrl,
      });

   c. Pass `socialProvider` as `oidcClient` to createSocialAuthService (it's the same interface).
      This works because createSocialProvider returns a SocialProviderClient which is
      type-aliased as OIDCClient.

   d. UPDATE the import: change `createOIDCClient` to `createSocialProvider` (or keep
      createOIDCClient if using the backward-compat alias).

3. UPDATE apps/auth-server/src/services/social-auth-service.ts:

   a. In initiateAuthorize(): REMOVE these lines:
      - const directSignIn = `social:${request.provider}`;
      - The `directSignIn` property from the buildAuthorizationUrl call

   b. The buildAuthorizationUrl call should now be:
      const urlResult = await oidcClient.buildAuthorizationUrl({
        codeVerifier,
        state: stateResult.value,
        nonce,
        scopes: ['profile', 'email'],
      });

   c. UPDATE JSDoc comments: replace "Logto" references with "OAuth provider" or "Google".
      - "Logto authorization URL" → "OAuth provider authorization URL"
      - "OAuth callback from Logto" → "OAuth callback from the identity provider"

   d. UPDATE the SocialAuthServiceDeps type if needed — the `oidcClient` field type
      should still work via the type alias. If you renamed it, update accordingly.

4. UPDATE apps/auth-server/tests/helpers/config.ts:
   - REMOVE LOGTO_APP_ID, LOGTO_APP_SECRET, LOGTO_ENDPOINT, LOGTO_MANAGEMENT_API_RESOURCE
     from the test environment
   - ADD GOOGLE_CLIENT_ID: 'test-google-client-id', GOOGLE_CLIENT_SECRET: 'test-google-secret'
   - UPDATE the mock AppConfig to remove logto section and add google under socialAuth

VALIDATION:
pnpm --filter @bastion/auth-server typecheck && pnpm --filter @bastion/auth-server lint
Fix any type errors until both pass. Tests may still fail at this point — that's Step 4.
PROMPT

read -r -d '' PROMPT_04 <<'PROMPT' || true
Read AGENTS.md fully. You are the Test Agent.

TASK: Rewrite tests for the Arctic migration. There are 3 test files to update and 1 to replace.

1. REPLACE packages/auth-core/tests/unit/oauth/oidc-client.test.ts
   → RENAME to social-provider.test.ts (delete old file, create new one)

   Test the createSocialProvider factory:
   a. "should build authorization URL with correct params":
      - Mock the Arctic Google class (vi.mock('arctic'))
      - Verify createAuthorizationURL is called with state, codeVerifier, scopes
      - Verify the returned URL is wrapped in ok()

   b. "should return error when authorization URL building fails":
      - Mock Google.createAuthorizationURL to throw
      - Verify err() with SOCIAL_AUTH_URL_FAILED code

   c. "should exchange code and return user info":
      - Mock Google.validateAuthorizationCode to return mock OAuth2Tokens
      - Mock jose.decodeJwt to return mock claims (sub, email, email_verified, name, picture)
      - Mock global fetch for the Google userinfo endpoint
      - Verify the returned OIDCUserInfo has correct fields

   d. "should return error when code exchange fails":
      - Mock Google.validateAuthorizationCode to throw
      - Verify err() with SOCIAL_CODE_EXCHANGE_FAILED code

   e. "generatePKCECodeVerifier should return a string":
      - Call generatePKCECodeVerifier(), verify it returns a non-empty string

   f. "generateOAuthState should return a string":
      - Call generateOAuthState(), verify it returns a non-empty string

   g. "generateOAuthNonce should return a string":
      - Call generateOAuthNonce(), verify it returns a non-empty string

2. UPDATE apps/auth-server/tests/unit/services/social-auth-service.test.ts:
   - Update the mock OIDCClient to NOT include directSignIn in assertions
   - If any test asserts that buildAuthorizationUrl was called with directSignIn,
     remove that assertion
   - Update any Logto-referencing URLs in test expectations
     (e.g., 'https://logto.test/oidc/auth?...' → 'https://accounts.google.com/o/oauth2/auth?...'
     or just use a generic 'https://oauth.test/authorize?state=...')
   - Verify all 5 service methods still have tests: initiateAuthorize, handleCallback,
     exchangeTicket, listLinkedAccounts, unlinkAccount

3. UPDATE apps/auth-server/tests/unit/routes/social-auth.test.ts:
   - Update any mock return values that reference Logto URLs
   - Replace 'https://logto.test/...' with 'https://accounts.google.com/...' or generic URLs

4. UPDATE apps/auth-server/tests/unit/config/index.test.ts:
   - Remove tests for LOGTO_APP_ID, LOGTO_APP_SECRET, LOGTO_ENDPOINT, LOGTO_MANAGEMENT_API_RESOURCE
   - Add tests for GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET validation:
     * "should fail when SOCIAL_AUTH_ENABLED is true and GOOGLE_CLIENT_ID is empty"
     * "should pass when SOCIAL_AUTH_ENABLED is false and Google vars are empty"
   - Update the valid environment fixture to include GOOGLE_CLIENT_ID/SECRET instead of LOGTO_*

5. CHECK for any other test files that reference logto/Logto/LOGTO:
   grep -r "logto\|Logto\|LOGTO" --include="*.test.ts" apps/ packages/
   Update any remaining references.

CONSTRAINTS:
- Follow test naming: `should [expected behavior] when [condition]`
- Use Arrange/Act/Assert pattern
- Reset mocks between tests (afterEach)
- No snapshot tests for auth logic
- All tests must be isolated (no execution order dependency)

VALIDATION:
pnpm test
ALL tests across ALL packages must pass. Fix any failures.
Then run:
pnpm typecheck && pnpm lint
Fix until all three pass with zero errors.
PROMPT

read -r -d '' PROMPT_05 <<'PROMPT' || true
Read AGENTS.md fully. You are the Ops Agent.

TASK: Remove all Logto infrastructure references.

1. UPDATE docker/docker-compose.yml:
   - REMOVE the entire `logto:` service block (image, container_name, ports, environment, depends_on)
   - Keep all other services (postgres, valkey, openfga-migrate, openfga)
   - Do NOT remove any volumes

2. UPDATE docker/docker-compose.test.yml (if it exists and has Logto):
   - Remove any Logto service blocks

3. UPDATE .env.example:
   - REMOVE the "# Logto" section with all 4 LOGTO_* variables
   - ADD a "# Google OAuth (Social Sign-In)" section:
     GOOGLE_CLIENT_ID=<from-google-cloud-console>
     GOOGLE_CLIENT_SECRET=<from-google-cloud-console>

4. CHECK if a .env file exists in the repo root:
   - If yes, update it the same way (remove LOGTO_*, add GOOGLE_*)
   - If it contains real secrets, leave them as placeholders

5. UPDATE docker/Dockerfile (if it exists):
   - Remove any Logto-related environment variables or health checks
   - Check if LOGTO_ENDPOINT appears in any HEALTHCHECK or ENV instructions

6. UPDATE scripts/setup.sh (if it references Logto):
   - Remove any Logto setup steps
   - Add a note about configuring Google OAuth credentials

7. UPDATE scripts/start-services.sh (if it references Logto):
   - Remove any Logto container start commands
   - Remove any Logto health checks

VALIDATION:
docker compose -f docker/docker-compose.yml config
Verify the compose file is valid YAML with no Logto references.

grep -r "logto\|Logto\|LOGTO" docker/ scripts/ .env* --include="*.yml" --include="*.yaml" --include="*.sh" --include="*.env*"
Should return zero matches (except maybe in log files which don't matter).
PROMPT

read -r -d '' PROMPT_06 <<'PROMPT' || true
Read AGENTS.md fully. You are the Ops Agent.

TASK: Update all documentation to remove Logto references and document the Arctic architecture.

1. SUPERSEDE docs/adr/0001-use-logto-as-idp.md:
   - Change Status from "Accepted" to "Superseded by ADR-0008"
   - Add a note at the top: "Superseded: Bastion no longer uses Logto. See ADR-0008."

2. SUPERSEDE docs/adr/0007-social-sign-in-via-logto.md (if it exists):
   - Change Status from "Accepted" to "Superseded by ADR-0008"
   - Add a note at the top: "Superseded: Social sign-in now uses Arctic directly. See ADR-0008."

3. CREATE docs/adr/0008-arctic-replaces-logto-for-social-sign-in.md:
   Use the ADR template from docs/adr/TEMPLATE.md.

   Status: Accepted
   Date: 2026-02-18

   Context:
   - Bastion used Logto as an OIDC federation broker to proxy social sign-in (Google)
   - Logto added infrastructure complexity: separate container, separate database,
     OIDC discovery latency, Logto-specific parameters (direct_sign_in)
   - Bastion already handles all core auth (passwords, sessions, tokens, MFA) directly
   - The only thing Logto provided was OAuth provider integration

   Decision:
   - Replace Logto with Arctic (https://arcticjs.dev/) for direct OAuth provider integration
   - Arctic is a lightweight, zero-dependency OAuth 2.0 library with 50+ built-in providers
   - Auth-server now talks directly to Google's OAuth endpoints (no OIDC intermediary)
   - The OIDCClient interface is preserved as SocialProviderClient for backward compatibility

   Consequences:
   Easier:
   - One fewer service to deploy and maintain
   - No separate database for Logto
   - Lower latency (no OIDC discovery, no intermediary redirect)
   - Simpler debugging (fewer moving parts)
   - Adding providers (GitHub, Discord) requires only Arctic config, no Logto connector setup
   Harder:
   - Must handle each provider's userinfo format directly (Arctic doesn't normalize claims)
   - No admin UI for managing social connectors (config is in environment variables)
   - OIDC compliance is manual per-provider rather than delegated to Logto

4. UPDATE AGENTS.md:
   - Section 1 (Project Identity table):
     * IdP: "Direct OAuth via Arctic (no external IdP)" (remove Logto)
     * OIDC Client: "Arctic v3.x" (remove openid-client)
   - Section 12 (Environment Variables):
     * REMOVE all LOGTO_* variables
     * ADD GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET with descriptions
   - Section 13.1 (Approved Dependencies — Runtime):
     * REMOVE `openid-client`
     * ADD `arctic` with description
   - Section 13.2 (Forbidden Dependencies):
     * ADD `openid-client` with note: "(replaced by arctic for social sign-in)"

5. UPDATE CLAUDE.md in the same way as AGENTS.md if it has matching sections.

6. UPDATE README.md:
   - Remove Logto from any architecture diagrams or service lists
   - Update the "Prerequisites" or "Services" section
   - If there's a "Getting Started" or "Setup" section mentioning Logto, update it

7. UPDATE docs/DEPLOYMENT.md:
   - Remove Logto from infrastructure requirements (no more 1 vCPU / 1 GB RAM for Logto)
   - Remove Logto environment variables from the deployment config
   - Add Google OAuth credential setup instructions
   - Update any docker-compose references

8. UPDATE docs/SECURITY-MODEL.md (if it mentions Logto):
   - Update the social sign-in flow description
   - Remove references to Logto OIDC discovery and direct_sign_in

9. UPDATE packages/openapi-spec/spec.yaml:
   - In the /auth/social/callback GET endpoint description:
     Replace any mention of "Logto" with "the external identity provider" or "Google OAuth"
   - Check all other endpoint descriptions for Logto references

VALIDATION:
grep -ri "logto" docs/ packages/openapi-spec/ README.md AGENTS.md CLAUDE.md \
  --include="*.md" --include="*.yaml" --include="*.yml" | grep -v "Superseded\|ADR-0008\|replaced\|no longer"
Should return zero results (all remaining references should be in supersession notes only).
PROMPT

read -r -d '' PROMPT_07 <<'PROMPT' || true
Read AGENTS.md fully. You are the UI Agent.

TASK: Clean up any Logto references in the bastion-ui codebase.

1. Search for Logto references in the UI:
   grep -ri "logto" apps/bastion-ui/ --include="*.ts" --include="*.tsx"

2. UPDATE apps/bastion-ui/src/tests/mocks/handlers.ts:
   - If any mock redirectUrl contains 'logto' (e.g., 'https://logto.test/oidc/auth?state=mock-state'),
     replace with 'https://accounts.google.com/o/oauth2/v2/auth?state=mock-state'

3. UPDATE any UI component comments that mention Logto:
   - apps/bastion-ui/src/pages/auth/social-callback.tsx: if comments say "redirect from Logto",
     change to "redirect from OAuth provider"
   - apps/bastion-ui/src/components/forms/social-sign-in-button.tsx: similar comment cleanup

4. CHECK UI tests for Logto references:
   grep -ri "logto" apps/bastion-ui/ --include="*.test.ts" --include="*.test.tsx"
   Update any found references.

5. DO NOT change any functional code — the UI is already provider-agnostic.
   Only comments, mock URLs, and test fixtures need updating.

VALIDATION:
pnpm --filter @bastion/bastion-ui test && pnpm --filter @bastion/bastion-ui build
pnpm --filter @bastion/bastion-ui typecheck && pnpm --filter @bastion/bastion-ui lint
Fix any issues until all commands pass.

Then verify no Logto references remain:
grep -ri "logto" apps/bastion-ui/ --include="*.ts" --include="*.tsx"
Should return zero results.
PROMPT

read -r -d '' PROMPT_08 <<'PROMPT' || true
Read AGENTS.md fully. You are the Ops Agent performing final validation.

TASK: Complete regression validation of the Logto → Arctic migration.

1. RUN FULL TEST SUITE:
   pnpm test
   → ALL tests must pass. Report total test count.
   → If any fail, fix them before proceeding.

2. RUN TYPE CHECK:
   pnpm typecheck
   → Zero TypeScript errors.

3. RUN LINTER:
   pnpm lint
   → Zero warnings, zero errors.

4. RUN BUILD:
   pnpm build
   → All packages must build successfully.

5. VERIFY ZERO LOGTO REFERENCES in source code:
   grep -ri "logto" --include="*.ts" --include="*.tsx" --include="*.yaml" --include="*.yml" \
     --include="*.json" --include="*.env*" \
     apps/ packages/ docker/ scripts/ .env* \
     | grep -v node_modules | grep -v dist | grep -v coverage \
     | grep -v ".log" | grep -v ".prompt.txt"

   EXCEPTIONS ALLOWED:
   - docs/adr/0001-*.md (superseded note)
   - docs/adr/0007-*.md (superseded note)
   - docs/adr/0008-*.md (migration rationale)
   - CHANGELOG.md (historical entries)
   - pnpm-lock.yaml (may reference old packages)
   - logs/ directory (historical prompt logs)

   NO references should remain in:
   - Any .ts or .tsx source file
   - Any .yaml or .yml config file
   - Any .env or .env.example file
   - Any package.json
   - docker-compose.yml
   - scripts/

6. VERIFY openid-client IS GONE:
   grep -r "openid-client" --include="*.ts" --include="*.json" \
     apps/ packages/ | grep -v node_modules | grep -v dist | grep -v pnpm-lock
   Should return zero results.

7. VERIFY ARCTIC IS PRESENT:
   grep -r "arctic" packages/auth-core/package.json
   Should show "arctic" in dependencies.

8. VERIFY DOCKER COMPOSE IS CLEAN:
   docker compose -f docker/docker-compose.yml config 2>&1 | grep -i logto
   Should return zero results.

9. GENERATE A SUMMARY:
   Report:
   - Total tests passing
   - Files modified in this migration
   - Dependencies removed (openid-client, Logto container)
   - Dependencies added (arctic)
   - Environment variables removed (LOGTO_*)
   - Environment variables added (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET)
   - ADRs created/superseded
   - Any remaining issues or follow-up tasks

DONE WHEN: All tests pass, zero type errors, zero lint errors, build succeeds,
and zero unauthorized Logto references remain in the codebase.
PROMPT

# ============================================================================
# Step-Prompt Mapping
# ============================================================================

declare -A STEP_PROMPT_MAP=(
  ["arctic-step-01-deps"]="$PROMPT_01"
  ["arctic-step-02-provider"]="$PROMPT_02"
  ["arctic-step-03-config"]="$PROMPT_03"
  ["arctic-step-04-tests"]="$PROMPT_04"
  ["arctic-step-05-infra"]="$PROMPT_05"
  ["arctic-step-06-docs"]="$PROMPT_06"
  ["arctic-step-07-ui"]="$PROMPT_07"
  ["arctic-step-08-regression"]="$PROMPT_08"
)

declare -A STEP_NUM_MAP=(
  [1]="arctic-step-01-deps"
  [2]="arctic-step-02-provider"
  [3]="arctic-step-03-config"
  [4]="arctic-step-04-tests"
  [5]="arctic-step-05-infra"
  [6]="arctic-step-06-docs"
  [7]="arctic-step-07-ui"
  [8]="arctic-step-08-regression"
)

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
    --migrate-only)
      RUN_MODE="migrate"
      ;;
    --regression-only)
      RUN_MODE="regression"
      ;;
    --step)
      shift
      SINGLE_STEP="$1"
      RUN_MODE="single"
      ;;
    *)
      echo "Usage: $0 [--reset|--status|--retry|--migrate-only|--regression-only|--step N]"
      exit 1
      ;;
  esac
  shift
done

fix_stale_running
show_dashboard
log "Starting Arctic Migration PromptBook execution (mode: $RUN_MODE)..."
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
      fail "Invalid step number: $SINGLE_STEP (valid: 1-8)"
      exit 1
    fi
    prompt="${STEP_PROMPT_MAP[$step_id]}"
    run_prompt "$step_id" "$prompt" || {
      fail "Step $SINGLE_STEP failed."
      show_dashboard
      exit 1
    }
    ;;

  migrate)
    for step in "${MIGRATE_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done
    ;;

  regression)
    for step in "${REGRESSION_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done
    ;;

  all)
    # Run migration steps
    for step in "${MIGRATE_STEPS[@]}"; do
      run_step_if_ready "$step" "${STEP_PROMPT_MAP[$step]}"
    done

    # Run regression
    for step in "${REGRESSION_STEPS[@]}"; do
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
success "Arctic Migration PromptBook execution complete!"

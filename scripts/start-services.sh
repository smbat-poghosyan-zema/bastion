#!/usr/bin/env bash
set -uo pipefail

# ============================================================================
# Bastion Service Starter
#
# Starts all infrastructure and application services needed for testing.
# Logs application output to /tmp/ for easy debugging.
#
# Usage:
#   ./scripts/start-services.sh          # Start everything
#   ./scripts/start-services.sh --stop   # Stop application processes
#   ./scripts/start-services.sh --status # Check what's running
# ============================================================================

BASTION_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AUTH_SERVER_LOG="/tmp/auth-server.log"
BASTION_UI_LOG="/tmp/bastion-ui.log"
PID_DIR="/tmp/bastion-pids"

mkdir -p "$PID_DIR"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
BOLD='\033[1m'
NC='\033[0m'

log()     { echo -e "${BLUE}[$(date +%H:%M:%S)]${NC} $1"; }
success() { echo -e "${GREEN}[$(date +%H:%M:%S)] ✓${NC} $1"; }
warn()    { echo -e "${YELLOW}[$(date +%H:%M:%S)] ⚠${NC} $1"; }
fail()    { echo -e "${RED}[$(date +%H:%M:%S)] ✗${NC} $1"; }

# ============================================================================
# Process helpers
# ============================================================================

save_pid() {
  echo "$2" > "$PID_DIR/$1.pid"
}

get_pid() {
  local pid_file="$PID_DIR/$1.pid"
  if [[ -f "$pid_file" ]]; then
    cat "$pid_file"
  fi
}

is_running() {
  local pid
  pid=$(get_pid "$1")
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
    return 0
  fi
  return 1
}

stop_process() {
  local name="$1"
  local pid
  pid=$(get_pid "$name")
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
    log "Stopping $name (PID $pid)..."
    kill -TERM "$pid" 2>/dev/null || true
    sleep 2
    if kill -0 "$pid" 2>/dev/null; then
      kill -KILL "$pid" 2>/dev/null || true
    fi
    rm -f "$PID_DIR/$name.pid"
    success "$name stopped"
  else
    log "$name is not running"
    rm -f "$PID_DIR/$name.pid"
  fi
}

# ============================================================================
# Health checks
# ============================================================================

wait_for_url() {
  local url="$1"
  local name="$2"
  local max_wait="${3:-30}"
  local elapsed=0

  log "Waiting for $name ($url)..."
  while [[ $elapsed -lt $max_wait ]]; do
    if curl -sf "$url" > /dev/null 2>&1; then
      success "$name is ready ($elapsed seconds)"
      return 0
    fi
    sleep 1
    ((elapsed++))
  done

  fail "$name did not become ready within ${max_wait}s"
  return 1
}

# ============================================================================
# Commands
# ============================================================================

show_status() {
  echo ""
  echo -e "${BOLD}========== Bastion Services Status ==========${NC}"
  echo ""

  # Docker services
  if command -v docker &>/dev/null; then
    local pg_status="stopped"
    local valkey_status="stopped"
    local fga_status="stopped"

    if docker ps --format '{{.Names}}' 2>/dev/null | grep -q postgres; then
      pg_status="${GREEN}running${NC}"
    else
      pg_status="${RED}stopped${NC}"
    fi

    if docker ps --format '{{.Names}}' 2>/dev/null | grep -q valkey; then
      valkey_status="${GREEN}running${NC}"
    else
      valkey_status="${RED}stopped${NC}"
    fi

    if docker ps --format '{{.Names}}' 2>/dev/null | grep -q openfga; then
      fga_status="${GREEN}running${NC}"
    else
      fga_status="${RED}stopped${NC}"
    fi

    printf "  %-30s %b\n" "PostgreSQL (Docker)" "$pg_status"
    printf "  %-30s %b\n" "Valkey (Docker)" "$valkey_status"
    printf "  %-30s %b\n" "OpenFGA (Docker)" "$fga_status"
  fi

  # App services
  if is_running "auth-server"; then
    printf "  %-30s %b\n" "auth-server (:3000)" "${GREEN}running${NC} (PID $(get_pid auth-server))"
  else
    printf "  %-30s %b\n" "auth-server (:3000)" "${RED}stopped${NC}"
  fi

  if is_running "bastion-ui"; then
    printf "  %-30s %b\n" "bastion-ui (:5173)" "${GREEN}running${NC} (PID $(get_pid bastion-ui))"
  else
    printf "  %-30s %b\n" "bastion-ui (:5173)" "${RED}stopped${NC}"
  fi

  echo ""

  # Health checks
  if curl -sf http://localhost:3000/health > /dev/null 2>&1; then
    printf "  %-30s %b\n" "auth-server health" "${GREEN}healthy${NC}"
  else
    printf "  %-30s %b\n" "auth-server health" "${RED}unhealthy${NC}"
  fi

  if curl -sf http://localhost:5173 > /dev/null 2>&1; then
    printf "  %-30s %b\n" "bastion-ui health" "${GREEN}reachable${NC}"
  else
    printf "  %-30s %b\n" "bastion-ui health" "${RED}unreachable${NC}"
  fi

  echo ""
  echo -e "${BOLD}==============================================${NC}"
  echo ""
  echo "  Logs:"
  echo "    auth-server: $AUTH_SERVER_LOG"
  echo "    bastion-ui:  $BASTION_UI_LOG"
  echo ""
}

stop_all() {
  log "Stopping application services..."
  stop_process "auth-server"
  stop_process "bastion-ui"
  success "Application services stopped."
  echo ""
  echo "Docker services are still running. To stop them:"
  echo "  docker compose -f $BASTION_DIR/docker/docker-compose.yml down"
}

start_all() {
  echo ""
  echo -e "${BOLD}========== Starting Bastion Services ==========${NC}"
  echo ""

  # ── Step 1: Docker infrastructure ──────────────────────────────────────
  log "Starting Docker infrastructure..."
  if ! docker compose -f "$BASTION_DIR/docker/docker-compose.yml" up -d 2>/dev/null; then
    # Try alternative compose command
    if ! docker-compose -f "$BASTION_DIR/docker/docker-compose.yml" up -d 2>/dev/null; then
      fail "Could not start Docker services. Is Docker running?"
      exit 1
    fi
  fi
  success "Docker containers started"

  # Wait for infrastructure
  wait_for_url "http://localhost:8080/healthz" "OpenFGA" 30 || true

  # Check Postgres via pg_isready or by port
  local pg_ready=false
  for i in $(seq 1 15); do
    if docker exec "$(docker ps -q --filter name=postgres 2>/dev/null | head -1)" pg_isready -U bastion 2>/dev/null; then
      pg_ready=true
      break
    fi
    sleep 1
  done
  if [[ "$pg_ready" == true ]]; then
    success "PostgreSQL is ready"
  else
    warn "PostgreSQL readiness check inconclusive — proceeding anyway"
  fi

  # ── Step 2: auth-server ────────────────────────────────────────────────
  if is_running "auth-server"; then
    warn "auth-server is already running (PID $(get_pid auth-server))"
  else
    log "Starting auth-server..."
    cd "$BASTION_DIR"
    pnpm --filter @bastion/auth-server dev > "$AUTH_SERVER_LOG" 2>&1 &
    save_pid "auth-server" $!
    success "auth-server started (PID $!, log: $AUTH_SERVER_LOG)"
  fi

  # ── Step 3: bastion-ui ────────────────────────────────────────────────
  if is_running "bastion-ui"; then
    warn "bastion-ui is already running (PID $(get_pid bastion-ui))"
  else
    log "Starting bastion-ui..."
    cd "$BASTION_DIR"
    pnpm --filter @bastion/bastion-ui dev > "$BASTION_UI_LOG" 2>&1 &
    save_pid "bastion-ui" $!
    success "bastion-ui started (PID $!, log: $BASTION_UI_LOG)"
  fi

  # ── Step 4: Wait for health ───────────────────────────────────────────
  echo ""
  wait_for_url "http://localhost:3000/health" "auth-server" 30 || {
    warn "auth-server may still be starting. Check: tail -f $AUTH_SERVER_LOG"
  }
  wait_for_url "http://localhost:5173" "bastion-ui" 20 || {
    warn "bastion-ui may still be starting. Check: tail -f $BASTION_UI_LOG"
  }

  echo ""
  echo -e "${BOLD}==============================================${NC}"
  echo ""
  success "All services started!"
  echo ""
  echo "  auth-server: http://localhost:3000"
  echo "  bastion-ui:  http://localhost:5173"
  echo ""
  echo "  Logs:"
  echo "    tail -f $AUTH_SERVER_LOG"
  echo "    tail -f $BASTION_UI_LOG"
  echo ""
}

# ============================================================================
# Main
# ============================================================================

case "${1:-start}" in
  --stop|stop)
    stop_all
    ;;
  --status|status)
    show_status
    ;;
  --help|-h)
    echo "Usage: $0 [--stop|--status|--help]"
    echo ""
    echo "  (default)  Start all Docker + application services"
    echo "  --stop     Stop application processes (keeps Docker running)"
    echo "  --status   Show status of all services"
    exit 0
    ;;
  start|"")
    start_all
    ;;
  *)
    echo "Usage: $0 [--stop|--status|--help]"
    exit 1
    ;;
esac

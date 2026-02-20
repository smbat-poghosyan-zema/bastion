#!/usr/bin/env bash
set -euo pipefail

echo "==> Starting Bastion infrastructure..."
docker compose -f docker/docker-compose.yml up -d

echo "==> Installing dependencies..."
pnpm install

echo "==> Waiting for PostgreSQL to be healthy..."
until docker exec bastion-postgres pg_isready -U bastion > /dev/null 2>&1; do
  echo "    Waiting for PostgreSQL..."
  sleep 2
done
echo "    PostgreSQL is ready."

echo "==> Waiting for Valkey to be healthy..."
until docker exec bastion-valkey valkey-cli ping > /dev/null 2>&1; do
  echo "    Waiting for Valkey..."
  sleep 2
done
echo "    Valkey is ready."

echo ""
echo "============================================"
echo "  Bastion setup complete!"
echo "  Run 'pnpm dev' to start development."
echo "============================================"

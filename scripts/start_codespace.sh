#!/usr/bin/env bash
# Build and start Slotly in a GitHub Codespace:  bash scripts/start_codespace.sh
# Safe to run again after the codespace stops: it keeps the existing passwords and data.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${CODESPACE_NAME:?run this in the terminal of a GitHub Codespace}"
SITE="$CODESPACE_NAME-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"

# The passwords are generated here once. The file is git-ignored and must never be committed.
if ! grep -qs '^POSTGRES_PASSWORD=.' .env.production; then
  (umask 077 && cat > .env.production <<ENV
DOMAIN=$SITE
JWT_SECRET=$(openssl rand -hex 32)
PAYMENT_WEBHOOK_SECRET=$(openssl rand -hex 24)
POSTGRES_PASSWORD=$(openssl rand -hex 16)
ENV
  )
fi

# Naming the services leaves Caddy out; the APIs, database and Redis start as dependencies.
docker compose -f docker-compose.prod.yml -f compose.codespace.yml --env-file .env.production \
  up -d --build web notification-worker billing-worker

echo "Waiting for the services to be ready..."
for service in auth booking billing; do
  for attempt in $(seq 1 60); do
    curl -fs "http://localhost:3000/api/$service/health/ready" >/dev/null && continue 2
    sleep 3
  done
  echo "The $service service did not become ready. See the logs with:" >&2
  echo "  docker compose -f docker-compose.prod.yml -f compose.codespace.yml --env-file .env.production logs $service" >&2
  exit 1
done

if ! gh codespace ports visibility 3000:public -c "$CODESPACE_NAME"; then
  echo "Could not make port 3000 public. In the Ports tab, right-click 3000 > Port Visibility > Public."
fi
echo "Slotly is running: https://$SITE"

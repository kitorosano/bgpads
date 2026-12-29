#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-$HOME/bgpads}"
REPO_URL="${REPO_URL:-https://github.com/kitorosano/bgpads.git}"
BRANCH="${BRANCH:-feat/wss-relay}"
RELAY_DOMAIN="${RELAY_DOMAIN:-relay.kebu.dev}"
TRAEFIK_NETWORK="${TRAEFIK_NETWORK:-n8n-traefik_default}"
TRAEFIK_ENTRYPOINT="${TRAEFIK_ENTRYPOINT:-websecure}"
TRAEFIK_CERTRESOLVER="${TRAEFIK_CERTRESOLVER:-myresolver}"
RELAY_ALLOWED_ORIGINS="${RELAY_ALLOWED_ORIGINS:-https://bgpads.kebu.dev}"
CONTAINER_NAME="${CONTAINER_NAME:-bgpads-relay}"

if docker info >/dev/null 2>&1; then
  DOCKER_CMD=(docker)
elif sudo -n docker info >/dev/null 2>&1; then
  DOCKER_CMD=(sudo -n docker)
else
  echo "ERROR: Docker is not accessible (neither directly nor via sudo -n)." >&2
  exit 1
fi

if ! "${DOCKER_CMD[@]}" network inspect "$TRAEFIK_NETWORK" >/dev/null 2>&1; then
  echo "ERROR: External Traefik network '$TRAEFIK_NETWORK' does not exist." >&2
  exit 1
fi

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "Cloning $REPO_URL (branch $BRANCH) into $REPO_DIR..."
  git clone --branch "$BRANCH" --single-branch "$REPO_URL" "$REPO_DIR"
else
  echo "Updating repository in $REPO_DIR (branch $BRANCH)..."
  git -C "$REPO_DIR" fetch origin "$BRANCH"
  git -C "$REPO_DIR" checkout "$BRANCH"
  git -C "$REPO_DIR" pull --ff-only origin "$BRANCH"
fi

RELAY_DIR="$REPO_DIR/relay"
ENV_FILE="$RELAY_DIR/.env"

if [ ! -f "$ENV_FILE" ]; then
  (
    umask 077
    generated_token="$(openssl rand -base64 32 | tr -d '\n')"
    cat > "$ENV_FILE" <<EOF
RELAY_DOMAIN=${RELAY_DOMAIN}
TRAEFIK_NETWORK=${TRAEFIK_NETWORK}
TRAEFIK_ENTRYPOINT=${TRAEFIK_ENTRYPOINT}
TRAEFIK_CERTRESOLVER=${TRAEFIK_CERTRESOLVER}
PORT=3000
HOST=0.0.0.0
RELAY_DESKTOP_AUTH_TOKEN=${generated_token}
RELAY_ALLOWED_ORIGINS=${RELAY_ALLOWED_ORIGINS}
RELAY_TRUST_PROXY=true
RELAY_MAX_PAYLOAD_BYTES=65536
RELAY_HEARTBEAT_INTERVAL_MS=25000
RELAY_HEARTBEAT_TIMEOUT_MS=10000
RELAY_PAIRING_CODE_TTL_MS=120000
RELAY_PAIRING_MAX_ATTEMPTS=5
RELAY_MAX_MESSAGES_PER_SEC=30
RELAY_MAX_MESSAGE_BURST=60
RELAY_MAX_PAIR_ATTEMPTS_PER_MIN=10
RELAY_SESSION_OFFLINE_TTL_MS=300000
RELAY_CLEANUP_INTERVAL_MS=30000
EOF
  )
  chmod 600 "$ENV_FILE"
  echo "Created $ENV_FILE with generated RELAY_DESKTOP_AUTH_TOKEN (hidden)."
else
  chmod 600 "$ENV_FILE"
  echo "Keeping existing $ENV_FILE (permissions enforced to 600)."
fi

cd "$RELAY_DIR"
echo "Building and starting ${CONTAINER_NAME}..."
"${DOCKER_CMD[@]}" compose up -d --build --remove-orphans

echo "Waiting for Docker healthcheck on ${CONTAINER_NAME}..."
health_status=""
for _ in $(seq 1 30); do
  health_status="$("${DOCKER_CMD[@]}" inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$CONTAINER_NAME" 2>/dev/null || echo "missing")"
  if [ "$health_status" = "healthy" ]; then
    break
  fi
  if [ "$health_status" = "unhealthy" ]; then
    echo "ERROR: ${CONTAINER_NAME} reported unhealthy. Recent logs:" >&2
    "${DOCKER_CMD[@]}" logs --tail 30 "$CONTAINER_NAME" >&2 || true
    exit 1
  fi
  sleep 2
done

if [ "$health_status" != "healthy" ]; then
  echo "ERROR: Timed out waiting for ${CONTAINER_NAME} healthcheck (last status: ${health_status}). Recent logs:" >&2
  "${DOCKER_CMD[@]}" logs --tail 30 "$CONTAINER_NAME" >&2 || true
  exit 1
fi

echo "Docker healthcheck is healthy. Checking https://${RELAY_DOMAIN}/health..."
health_body=""
for _ in $(seq 1 30); do
  if health_body="$(curl -fsS --max-time 5 "https://${RELAY_DOMAIN}/health" 2>/dev/null)"; then
    echo "HTTPS healthcheck OK: ${health_body}"
    echo "Deploy completed cleanly for https://${RELAY_DOMAIN}."
    exit 0
  fi
  sleep 2
done

echo "ERROR: Timed out waiting for https://${RELAY_DOMAIN}/health." >&2
echo "Check Traefik logs and DNS for ${RELAY_DOMAIN}." >&2
exit 1

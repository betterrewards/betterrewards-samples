#!/usr/bin/env bash
# Runs a SQL query against the sample stack's database and prints the result
# (tuples only, pipe-separated). Usage: scripts/db.sh "<sql>"
set -euo pipefail

EXPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# The main repo, checked out next to this one (override with BR_MAIN_REPO).
MAIN_REPO="${BR_MAIN_REPO:-$EXPO_DIR/../../betterrewards}"
PROJECT="${BR_COMPOSE_PROJECT:-br-sample}"
STATE_DIR="$EXPO_DIR/.br-local"
ENV_FILE="$STATE_DIR/instance.env"
OVERRIDE_FILE="$STATE_DIR/compose.override.yml"

if [ $# -ne 1 ]; then
  echo "usage: db.sh \"<sql>\"" >&2
  exit 2
fi
if [ ! -f "$ENV_FILE" ]; then
  echo "no local instance state in $STATE_DIR; run scripts/local-instance.sh first" >&2
  exit 1
fi

docker compose -p "$PROJECT" \
  -f "$MAIN_REPO/docker-compose.yml" \
  -f "$OVERRIDE_FILE" \
  --project-directory "$MAIN_REPO" \
  --env-file "$ENV_FILE" \
  --profile dev-mail \
  exec -T postgres psql -U betterrewards -d betterrewards \
    -v ON_ERROR_STOP=1 -t -A -F '|' -c "$1"

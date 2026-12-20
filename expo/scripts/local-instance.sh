#!/usr/bin/env bash
# Starts (or stops) a local BetterRewards instance for the sample app.
#
#   scripts/local-instance.sh            start + seed (idempotent)
#   scripts/local-instance.sh --down     stop and delete the stack's volumes
#   scripts/local-instance.sh seed       (re)apply the seed SQL
#   scripts/local-instance.sh status     docker compose ps
#
# Runs the main repo's docker-compose.yml under its own project name
# (br-sample) on ports 3510-3513 by default, so other stacks keep running.
# Override with BR_APP_PORT / BR_POSTGRES_PORT / BR_MAILPIT_UI_PORT /
# BR_MAILPIT_SMTP_PORT. State (env file, compose override) lives in .br-local/.
set -euo pipefail

EXPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# The main repo, checked out next to this one (override with BR_MAIN_REPO).
MAIN_REPO="${BR_MAIN_REPO:-$EXPO_DIR/../../betterrewards}"
PROJECT="${BR_COMPOSE_PROJECT:-br-sample}"
IMAGE="${BR_INSTANCE_IMAGE:-betterrewards-br-sample:local}"
STATE_DIR="$EXPO_DIR/.br-local"
ENV_FILE="$STATE_DIR/instance.env"
OVERRIDE_FILE="$STATE_DIR/compose.override.yml"

APP_PORT="${BR_APP_PORT:-3510}"
POSTGRES_PORT="${BR_POSTGRES_PORT:-3511}"
MAILPIT_UI_PORT="${BR_MAILPIT_UI_PORT:-3512}"
MAILPIT_SMTP_PORT="${BR_MAILPIT_SMTP_PORT:-3513}"
APP_URL="http://localhost:$APP_PORT"

compose() {
  docker compose -p "$PROJECT" \
    -f "$MAIN_REPO/docker-compose.yml" \
    -f "$OVERRIDE_FILE" \
    --project-directory "$MAIN_REPO" \
    --env-file "$ENV_FILE" \
    --profile dev-mail "$@"
}

port_free() {
  ! lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

ensure_state() {
  mkdir -p "$STATE_DIR"
  cat > "$OVERRIDE_FILE" <<YAML
services:
  app:
    image: $IMAGE
  migrate:
    image: $IMAGE
  worker:
    image: $IMAGE
YAML
  if [ ! -f "$ENV_FILE" ]; then
    for port in "$APP_PORT" "$POSTGRES_PORT" "$MAILPIT_UI_PORT" "$MAILPIT_SMTP_PORT"; do
      if ! port_free "$port"; then
        echo "port $port is already in use; pick free ports with BR_APP_PORT / BR_POSTGRES_PORT / BR_MAILPIT_UI_PORT / BR_MAILPIT_SMTP_PORT" >&2
        exit 1
      fi
    done
    local secret
    secret="$(openssl rand -base64 32)"
    cat > "$ENV_FILE" <<ENV
AUTH_SECRET=$secret
APP_URL=$APP_URL
APP_PORT=$APP_PORT
POSTGRES_PORT=$POSTGRES_PORT
TRACKING_DOMAIN=go.example.test
SMTP_HOST=mailpit
SMTP_PORT=1025
EMAIL_FROM=Rewards <rewards@example.com>
MAILPIT_UI_PORT=$MAILPIT_UI_PORT
MAILPIT_SMTP_PORT=$MAILPIT_SMTP_PORT
APPROVE_CRON=* * * * *
ENV
    echo "wrote $ENV_FILE (app port $APP_PORT)"
  fi
}

ensure_image() {
  if docker image inspect "$IMAGE" >/dev/null 2>&1; then
    return 0
  fi
  if docker image inspect betterrewards:local >/dev/null 2>&1 && [ "${BR_INSTANCE_REBUILD:-0}" != "1" ]; then
    echo "== reusing the existing betterrewards:local image as $IMAGE"
    docker tag betterrewards:local "$IMAGE"
    return 0
  fi
  echo "== building $IMAGE from $MAIN_REPO"
  docker build -q -t "$IMAGE" "$MAIN_REPO" >/dev/null
}

wait_health() {
  for _ in $(seq 1 480); do
    if curl -fsS -o /dev/null "$APP_URL/api/health" 2>/dev/null; then
      return 0
    fi
    sleep 0.5
  done
  echo "instance did not become healthy at $APP_URL/api/health" >&2
  compose logs --tail 100 || true
  return 1
}

seed() {
  echo "== seeding the sample instance"
  compose exec -T postgres psql -U betterrewards -d betterrewards -v ON_ERROR_STOP=1 <<'SQL'
update settings
set business_name = 'BR Sample',
    website_url = 'http://localhost:3510/',
    onboarding_completed_at = coalesce(onboarding_completed_at, now()),
    android_package_name = 'network.betterrewards.sample.expo',
    ios_bundle_id = 'network.betterrewards.sample.expo',
    app_url_scheme = 'brsample'
where id = 1;

insert into programs (
  id, name, slug, is_default, status, destination_url,
  rate_type, rate_bps, duration_kind, hold_days, attribution_window_days,
  attribution_model, discount_bps, coupon_duration,
  app_store_offer_id, google_play_offer_id, app_links, listed,
  description
) values (
  'prg_br_sample', 'BR Sample Partners', 'br-sample-partners', true, 'active',
  'https://example.com/pricing',
  'percent', 2000, 'lifetime', 30, 90,
  'last_click', 2000, 'forever',
  'sample-offer', 'sample-offer', true, true,
  'Local sample program for the Expo example app.'
) on conflict (id) do nothing;

insert into partners (id, program_id, status, name, email) values
  ('ptn_alice', 'prg_br_sample', 'approved', 'Alice', 'alice@example.test'),
  ('ptn_bob', 'prg_br_sample', 'approved', 'Bob', 'bob@example.test')
on conflict (id) do nothing;

insert into referral_codes (id, partner_id, code) values
  ('rc_alice', 'ptn_alice', 'alice'),
  ('rc_bob', 'ptn_bob', 'bob')
on conflict (id) do nothing;
SQL
}

up() {
  ensure_state
  ensure_image
  echo "== starting the stack (project $PROJECT, app $APP_URL)"
  compose up -d --quiet-pull
  wait_health
  seed
  echo "instance ready at $APP_URL (tracking domain go.example.test, partners alice/bob)"
}

down() {
  ensure_state
  echo "== stopping the stack and removing its volumes"
  compose down -v --remove-orphans
}

case "${1:-up}" in
  up | --up | start) up ;;
  --down | down | stop) down ;;
  seed) ensure_state; seed ;;
  status) ensure_state; compose ps ;;
  *)
    echo "usage: local-instance.sh [--down|seed|status]" >&2
    exit 2
    ;;
esac

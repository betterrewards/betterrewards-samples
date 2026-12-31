#!/usr/bin/env bash
# A local BetterRewards instance to try the samples against. Every sample runs it as
# `npm run instance`.
#
#   scripts/instance.sh              start (or restart) and seed it
#   scripts/instance.sh down         stop it, delete its data and its webhooks
#   scripts/instance.sh sql "<sql>"  query its database
#
# Runs the main repo's docker-compose.yml under its own project name (br-samples) on ports
# 3520-3523. Payment providers deliver webhooks from the internet, so it opens a Cloudflare quick
# tunnel and uses its address as APP_URL; the address changes each time the tunnel is created. Set
# BR_TUNNEL_URL=https://<host> to use a tunnel you run yourself (it must serve
# http://localhost:3520), or BR_TUNNEL_URL=none for Stripe only.
#
# It looks for test keys in the samples' .env.local files (the environment wins):
#   stripe      STRIPE_SECRET_KEY: connected through the Stripe CLI, which needs no tunnel and
#               creates nothing in your Stripe account
#   revenuecat  REVENUECAT_V2_SECRET_KEY and REVENUECAT_PROJECT_ID: connected with a sandbox
#               webhook named br-sample. Without them, connect it in the admin.
#   app store   APP_STORE_PRIVATE_KEY_FILE and APP_STORE_ISSUER_ID: connected in sandbox mode
#   google play GOOGLE_PLAY_SERVICE_ACCOUNT_FILE: connected in sandbox mode
#   the others  connected in the admin; the keys here are only used to delete their webhooks
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SAMPLES="$(dirname "$HERE")"
# The main repo, checked out next to this one (override with BR_MAIN_REPO).
MAIN_REPO="${BR_MAIN_REPO:-$SAMPLES/../betterrewards}"
IMAGE="${BR_INSTANCE_IMAGE:-betterrewards:local}"
PROJECT=br-samples
TUNNEL=br-samples-tunnel
LISTENER=br-samples-stripe
STRIPE_CLI=stripe/stripe-cli:v1.55.14
STRIPE_EVENTS=checkout.session.completed,checkout.session.async_payment_succeeded,invoice.paid
STRIPE_EVENTS+=,payment_intent.succeeded,charge.refunded,charge.refund.updated
STRIPE_EVENTS+=,charge.dispute.created,charge.dispute.closed
STRIPE_EVENTS+=,customer.subscription.updated,customer.subscription.deleted
CLOUDFLARED=cloudflare/cloudflared:2024.12.2
LOCAL_URL=http://localhost:3520
STATE_DIR="$HERE/.br-local"
ENV_FILE="$STATE_DIR/instance.env"
OVERRIDE_FILE="$STATE_DIR/compose.override.yml"

# A setting from the environment or a sample's .env.local.
setting() { # NAME sample
  local value="${!1:-}"
  [ -n "$value" ] || value=$(sed -n "s/^$1=//p" "$SAMPLES/$2/.env.local" 2>/dev/null || true)
  printf '%s' "$value"
}

# A key file named in a sample's settings; `~` and paths relative to the sample work.
key_file() { # NAME sample
  local file
  file=$(setting "$1" "$2")
  [ -n "$file" ] || return 0
  file="${file/#\~/$HOME}"
  [[ "$file" == /* ]] || file="$SAMPLES/$2/$file"
  [ -f "$file" ] || { echo "$1: no file at $file" >&2; return 1; }
  printf '%s' "$file"
}

compose() {
  # The samples' keys share their names with the instance's settings. Passed on, they would make
  # the admin pages read-only; these providers are connected there, which also creates their webhooks.
  env -u PADDLE_API_KEY -u POLAR_ACCESS_TOKEN -u CREEM_API_KEY -u DODO_API_KEY \
    -u WAFFO_MERCHANT_ID -u WAFFO_PRIVATE_KEY -u WAFFO_STORE_ID \
    docker compose -p "$PROJECT" -f "$MAIN_REPO/docker-compose.yml" -f "$OVERRIDE_FILE" \
    --project-directory "$MAIN_REPO" --env-file "$ENV_FILE" --profile dev-mail "$@"
}

# Prints the public address, starting the quick tunnel if it is not running.
public_url() {
  case "${BR_TUNNEL_URL:-}" in
    none) echo "$LOCAL_URL"; return ;;
    ?*) echo "${BR_TUNNEL_URL%/}"; return ;;
  esac
  if [ "$(docker inspect -f '{{.State.Running}}' "$TUNNEL" 2>/dev/null)" != "true" ]; then
    docker rm -f "$TUNNEL" >/dev/null 2>&1 || true
    docker run -d --name "$TUNNEL" --network host "$CLOUDFLARED" tunnel --no-autoupdate \
      --url "$LOCAL_URL" >/dev/null
  fi
  local url
  for _ in $(seq 1 60); do
    # The address only works once the tunnel is connected.
    if docker logs "$TUNNEL" 2>&1 | grep -q 'Registered tunnel connection'; then
      url=$(docker logs "$TUNNEL" 2>&1 | grep -oE 'https://[a-z0-9.-]+\.trycloudflare\.com' | tail -1)
      echo "$url"
      return
    fi
    sleep 0.5
  done
  echo "no Cloudflare quick tunnel (they are rate-limited); see BR_TUNNEL_URL in this script" >&2
  exit 1
}

# webhooks.mjs, with the keys of all samples.
webhooks() {
  PADDLE_API_KEY=$(setting PADDLE_API_KEY nextjs-paddle) \
    POLAR_ACCESS_TOKEN=$(setting POLAR_ACCESS_TOKEN nextjs-polar) \
    CREEM_API_KEY=$(setting CREEM_API_KEY nextjs-creem) \
    DODO_API_KEY=$(setting DODO_API_KEY nextjs-dodo-payments) \
    WAFFO_MERCHANT_ID=$(setting WAFFO_MERCHANT_ID nextjs-waffo-pancake) \
    WAFFO_PRIVATE_KEY=$(setting WAFFO_PRIVATE_KEY nextjs-waffo-pancake) \
    REVENUECAT_V2_SECRET_KEY=$(setting REVENUECAT_V2_SECRET_KEY expo-revenuecat) \
    REVENUECAT_PROJECT_ID=$(setting REVENUECAT_PROJECT_ID expo-revenuecat) \
    node "$HERE/webhooks.mjs" "$@"
}

up() {
  [ -f "$MAIN_REPO/docker-compose.yml" ] || {
    echo "no betterrewards checkout at $MAIN_REPO (set BR_MAIN_REPO)" >&2
    exit 1
  }
  mkdir -p "$STATE_DIR"
  umask 077
  printf 'services:\n  app: { image: "%s" }\n  migrate: { image: "%s" }\n  worker: { image: "%s" }\n' \
    "$IMAGE" "$IMAGE" "$IMAGE" > "$OVERRIDE_FILE"

  # Kept across restarts: it encrypts the provider keys saved in the admin.
  local secret url previous revenuecat_secret=""
  secret=$(sed -n 's/^AUTH_SECRET=//p' "$ENV_FILE" 2>/dev/null || true)
  previous=$(sed -n 's/^APP_URL=//p' "$ENV_FILE" 2>/dev/null || true)
  url=$(public_url)
  if [ -n "$previous" ] && [ "$previous" != "$url" ]; then
    webhooks remove "$previous"
    echo "The public address changed: save each provider's key again in the admin."
  fi
  if [ -n "$(setting REVENUECAT_V2_SECRET_KEY expo-revenuecat)" ] && [[ "$url" == https://* ]]; then
    revenuecat_secret=$(sed -n 's/^REVENUECAT_WEBHOOK_SECRET=//p' "$ENV_FILE" 2>/dev/null || true)
    revenuecat_secret=${revenuecat_secret:-br_sample_$(openssl rand -hex 24)}
  fi
  cat > "$ENV_FILE" <<ENV
AUTH_SECRET=${secret:-$(openssl rand -base64 32)}
APP_URL=$url
APP_PORT=3520
POSTGRES_PORT=3521
MAILPIT_UI_PORT=3522
MAILPIT_SMTP_PORT=3523
SMTP_HOST=mailpit
SMTP_PORT=1025
EMAIL_FROM=Rewards <rewards@example.com>
TRACKING_DOMAIN=${BR_TRACKING_DOMAIN:-}
REVENUECAT_WEBHOOK_SECRET=$revenuecat_secret
REVENUECAT_MODE=${revenuecat_secret:+sandbox}
ENV

  # Stripe settings are passed in the environment and never written to a file.
  local stripe_key
  stripe_key=$(setting STRIPE_SECRET_KEY nextjs-stripe)
  docker rm -f "$LISTENER" >/dev/null 2>&1 || true
  case "$stripe_key" in
    sk_test_* | rk_test_*)
      export STRIPE_API_KEY="$stripe_key"
      STRIPE_WEBHOOK_SECRET=$(docker run --rm -e STRIPE_API_KEY "$STRIPE_CLI" listen --print-secret | tr -d '[:space:]')
      export STRIPE_WEBHOOK_SECRET
      ;;
    "") echo "STRIPE_SECRET_KEY is not set: starting without Stripe" ;;
    *) echo "STRIPE_SECRET_KEY is not a test-mode key" >&2; exit 1 ;;
  esac

  # So are the stores' keys.
  local app_store_key google_play_key app_id=network.betterrewards.sample.expo
  local ios_id android_id
  ios_id=$(setting APP_STORE_BUNDLE_ID expo-app-store)
  android_id=$(setting GOOGLE_PLAY_PACKAGE_NAME expo-google-play)
  ios_id=${ios_id:-$app_id}
  android_id=${android_id:-$app_id}
  app_store_key=$(key_file APP_STORE_PRIVATE_KEY_FILE expo-app-store)
  if [ -n "$app_store_key" ]; then
    # Apple names the file after the key: AuthKey_<KEY ID>.p8.
    APP_STORE_KEY_ID=$(basename "$app_store_key" .p8)
    export APP_STORE_KEY_ID="${APP_STORE_KEY_ID#AuthKey_}" APP_STORE_BUNDLE_ID="$ios_id"
    APP_STORE_ISSUER_ID=$(setting APP_STORE_ISSUER_ID expo-app-store)
    APP_STORE_PRIVATE_KEY=$(cat "$app_store_key")
    export APP_STORE_ISSUER_ID APP_STORE_PRIVATE_KEY APP_STORE_MODE=sandbox
  fi
  google_play_key=$(key_file GOOGLE_PLAY_SERVICE_ACCOUNT_FILE expo-google-play)
  if [ -n "$google_play_key" ]; then
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=$(cat "$google_play_key")
    export GOOGLE_PLAY_SERVICE_ACCOUNT_JSON GOOGLE_PLAY_PACKAGE_NAME="$android_id"
    export GOOGLE_PLAY_MODE=sandbox
  fi

  if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
    echo "== building $IMAGE from $MAIN_REPO"
    docker build -q -t "$IMAGE" "$MAIN_REPO" >/dev/null
  fi
  echo "== starting the instance"
  compose up -d --quiet-pull
  for _ in $(seq 1 360); do
    curl -fsS -o /dev/null "$LOCAL_URL/api/health" 2>/dev/null && break
    sleep 0.5
  done
  curl -fsS -o /dev/null "$LOCAL_URL/api/health" || { compose logs --tail 100; exit 1; }
  if [ -n "${STRIPE_API_KEY:-}" ]; then
    docker run -d --name "$LISTENER" --network host -e STRIPE_API_KEY "$STRIPE_CLI" listen \
      --forward-to "$LOCAL_URL/api/webhooks/billing/stripe" --events "$STRIPE_EVENTS" >/dev/null
    for _ in $(seq 1 60); do
      docker logs "$LISTENER" 2>&1 | grep -q Ready && break
      sleep 0.5
    done
    docker logs "$LISTENER" 2>&1 | grep -q Ready || {
      echo "the Stripe CLI did not start: docker logs $LISTENER" >&2
      exit 1
    }
  fi

  if [ -n "$revenuecat_secret" ]; then webhooks connect-revenuecat "$url" "$revenuecat_secret"; fi

  echo "== seeding a program and two partners"
  compose exec -T worker node worker/index.mjs create-owner owner@example.test >/dev/null
  sql >/dev/null <<SQL
update settings
set business_name = 'BR Sample', website_url = 'http://localhost:3530/',
    onboarding_completed_at = coalesce(onboarding_completed_at, now()),
    android_package_name = '$android_id',
    ios_bundle_id = '$ios_id', app_url_scheme = 'brsample'
where id = 1;
insert into programs (
  id, name, slug, is_default, status, destination_url, rate_type, rate_bps, duration_kind,
  hold_days, attribution_window_days, attribution_model, listed
) values (
  'prg_br_sample', 'BR Sample Partners', 'br-sample-partners', true, 'active',
  'http://localhost:3530/', 'percent', 2000, 'lifetime', 30, 90, 'last_click', true
) on conflict do nothing;
insert into partners (id, program_id, status, name, email) values
  ('ptn_alice', 'prg_br_sample', 'approved', 'Alice', 'alice@example.test'),
  ('ptn_bob', 'prg_br_sample', 'approved', 'Bob', 'bob@example.test')
on conflict do nothing;
insert into referral_codes (id, partner_id, code) values
  ('rc_alice', 'ptn_alice', 'alice'), ('rc_bob', 'ptn_bob', 'bob')
on conflict do nothing;
SQL
  cat <<TEXT

Instance   $url/admin   (sign in as owner@example.test)
Inbox      http://localhost:3522   (the sign-in link arrives here)
Snippet    $LOCAL_URL/v1/br.js
Partners   alice and bob, 20% commission: open a sample with ?via=alice, or type the code in the app
TEXT
}

sql() {
  compose exec -T postgres psql -U betterrewards -d betterrewards -v ON_ERROR_STOP=1 -t -A "$@"
}

case "${1:-up}" in
  up) up ;;
  down)
    if [ -f "$ENV_FILE" ]; then
      webhooks remove "$(sed -n 's/^APP_URL=//p' "$ENV_FILE")"
      compose down -v --remove-orphans
      rm -rf "$STATE_DIR"
    fi
    docker rm -f "$LISTENER" "$TUNNEL" >/dev/null 2>&1 || true
    ;;
  sql) sql -c "${2:?usage: instance.sh sql \"<sql>\"}" ;;
  *) echo "usage: instance.sh [up | down | sql \"<sql>\"]" >&2; exit 2 ;;
esac

# RevenueCat steps of run-ios.sh and run-android.sh (sourced, not run). They need
# EXPO_PUBLIC_REVENUECAT_API_KEY, REVENUECAT_V2_SECRET_KEY and REVENUECAT_PROJECT_ID, from the
# environment or .env.local (see .env.example), and are skipped without them.
#
# RevenueCat delivers its webhook from the internet, so rc_connect opens a Cloudflare quick tunnel
# to the local instance and creates a sandbox webhook for it; rc_disconnect removes both.

RC_TUNNEL=br-sample-revenuecat-tunnel
RC_WEBHOOK_ID=""
RC_READY=0

rc_api() { # method path [json]
  curl -fsS -X "$1" "https://api.revenuecat.com/v2/projects/$REVENUECAT_PROJECT_ID$2" \
    -H @<(printf 'Authorization: Bearer %s' "$REVENUECAT_V2_SECRET_KEY") \
    -H 'content-type: application/json' ${3:+--data "$3"}
}

# Before the instance starts: it reads the webhook secret from the environment.
rc_prepare() {
  local name value
  for name in EXPO_PUBLIC_REVENUECAT_API_KEY REVENUECAT_V2_SECRET_KEY REVENUECAT_PROJECT_ID; do
    value="${!name:-$(sed -n "s/^$name=//p" .env.local 2>/dev/null || true)}"
    if [ -z "$value" ]; then
      echo "== skipping RevenueCat: $name is not set (see .env.example)"
      return
    fi
    export "$name=$value"
  done
  case "$EXPO_PUBLIC_REVENUECAT_API_KEY" in
    test_*) ;;
    *) echo "EXPO_PUBLIC_REVENUECAT_API_KEY is not a Test Store key (test_…)" >&2; exit 1 ;;
  esac
  REVENUECAT_WEBHOOK_SECRET="br_sample_$(openssl rand -hex 24)"
  export REVENUECAT_WEBHOOK_SECRET REVENUECAT_MODE=sandbox
  RC_READY=1
}

rc_connect() {
  local url=""
  echo "== opening a public tunnel for RevenueCat's webhook"
  docker rm -f "$RC_TUNNEL" >/dev/null 2>&1 || true
  docker run -d --name "$RC_TUNNEL" --network host cloudflare/cloudflared:2024.12.2 \
    tunnel --no-autoupdate --url "$APP_URL" >/dev/null
  # The tunnel's name resolves a little after it connects. Asked too early, the local resolver
  # remembers that it does not exist, so ask over HTTPS and only once the tunnel is connected.
  for _ in $(seq 1 60); do
    sleep 1
    docker logs "$RC_TUNNEL" 2>&1 | grep -q 'Registered tunnel connection' || continue
    url="$(docker logs "$RC_TUNNEL" 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1)"
    curl -fsS -m 10 --doh-url https://1.1.1.1/dns-query -o /dev/null "$url/api/health" 2>/dev/null && break
    url=""
  done
  [ -n "$url" ] || fail "no public tunnel to the instance"
  RC_WEBHOOK_ID="$(rc_api POST /integrations/webhooks "{
    \"name\": \"br-sample\", \"environment\": \"sandbox\",
    \"url\": \"$url/api/webhooks/billing/revenuecat\",
    \"authorization_header\": \"Bearer $REVENUECAT_WEBHOOK_SECRET\"
  }" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).id))')"
  [ -n "$RC_WEBHOOK_ID" ] || fail "RevenueCat did not create the webhook"
}

rc_disconnect() {
  if [ -n "$RC_WEBHOOK_ID" ]; then
    rc_api DELETE "/integrations/webhooks/$RC_WEBHOOK_ID" >/dev/null \
      || echo "could not delete the RevenueCat webhook br-sample ($RC_WEBHOOK_ID)" >&2
  fi
  [ "$RC_READY" = 0 ] || docker rm -f "$RC_TUNNEL" >/dev/null 2>&1 || true
}

# Waits for the partner's commission on a RevenueCat purchase.
rc_assert_commission() { # partner how
  local earned=""
  for _ in $(seq 1 90); do
    earned="$(./scripts/db.sh "select e.kind || ' ' || e.amount || ' ' || e.state from commission_entries e
      join partners p on p.id = e.partner_id join billing_events b on b.id = e.source_event_id
      where p.name = '$1' and b.provider = 'revenuecat' order by e.created_at desc limit 1")"
    [ -n "$earned" ] && break
    sleep 1
  done
  [[ "$earned" =~ ^earning\ [1-9][0-9]*\ pending$ ]] || fail "DB: $1's commission on $2 (got '$earned')"
  echo "PASS DB: $1 earns on $2 ($earned)"
}

rc_run() {
  if [ "$RC_READY" = 0 ]; then return; fi
  rc_connect
  run_flow revenuecat-anonymous
  rc_assert_commission Alice "a purchase without an account"
  run_flow revenuecat-user
  rc_assert_commission Bob "a signed-in user's purchase"
}

# RevenueCat flows for run-ios.sh / run-android.sh (sourced, not run). Tests
# the sample in expo-revenuecat/: subscribe without an account, subscribe signed in, then
# buy the one-time product, and check each commission. The webhook and the public tunnel are made and
# removed by scripts/instance.sh, which reads the keys below.

# What the iOS connect step waits for on this app's first screen.
CONNECT_ID="without-account-link"

prepare() {
  local name value
  for name in EXPO_PUBLIC_REVENUECAT_API_KEY REVENUECAT_V2_SECRET_KEY REVENUECAT_PROJECT_ID; do
    value="$(printenv "$name" || true)"
    [ -n "$value" ] || value=$(sed -n "s/^$name=//p" "$APP_DIR/.env.local" 2>/dev/null || true)
    if [ -z "$value" ]; then
      echo "RevenueCat tests need $name: set it in expo-revenuecat/.env.local or the environment (see expo-revenuecat/.env.example)" >&2
      exit 1
    fi
    export "$name=$value"
  done
  case "$EXPO_PUBLIC_REVENUECAT_API_KEY" in
    test_*) ;;
    *) echo "EXPO_PUBLIC_REVENUECAT_API_KEY is not a Test Store key (test_…)" >&2; exit 1 ;;
  esac
}

after_instance_start() {
  : # instance.sh already connected RevenueCat from the keys prepare exported.
}

# Waits for the partner's commission on a RevenueCat purchase.
assert_commission() { # partner how event_type
  local earned=""
  for _ in $(seq 1 90); do
    earned="$("$INSTANCE" sql "select e.kind || ' ' || e.amount || ' ' || e.state from commission_entries e
      join partners p on p.id = e.partner_id join billing_events b on b.id = e.source_event_id
      where p.name = '$1' and b.provider = 'revenuecat' and b.event_type = '$3' order by e.created_at desc limit 1")"
    [ -n "$earned" ] && break
    sleep 1
  done
  [[ "$earned" =~ ^earning\ [1-9][0-9]*\ pending$ ]] || fail "DB: $1's commission on $2 (got '$earned')"
  echo "PASS DB: $1 earns on $2 ($earned)"
}

run_flows() {
  run_flow without-account
  assert_commission Alice "a subscription without an account" INITIAL_PURCHASE
  run_flow with-account
  assert_commission Bob "a signed-in user's subscription" INITIAL_PURCHASE
  run_flow buy-once
  assert_commission Bob "a one-time purchase" NON_RENEWING_PURCHASE
}

#!/usr/bin/env bash
# Phase 2 end to end: local instance + iOS simulator + debug build + Maestro
# flows + DB checks. Tears down the instance (and a simulator it booted)
# unless KEEP=1. The install-referrer flow is Android-only and skipped here;
# "offline" pauses the instance's app container, the simulator equivalent of
# airplane mode.
#
# Build recipe note: this machine's Xcode 27 originally shipped with an
# incomplete first launch (CoreSimulator framework older than xcodebuild
# expects), which disables simulator destinations. The script therefore
# builds for the generic iphonesimulator SDK and installs/launches via
# simctl (the same steps `expo run:ios` performs), with an ad-hoc identity
# and a fixed DEVELOPMENT_TEAM so entitlements are embedded and
# expo-secure-store works in the unsigned simulator build. Xcode first
# launch must be complete (`xcodebuild -checkFirstLaunchStatus` exits 0);
# see README.
set -euo pipefail

EXPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$EXPO_DIR"
mkdir -p .br-local

export BR_APP_PORT="${BR_APP_PORT:-3510}"
export BR_POSTGRES_PORT="${BR_POSTGRES_PORT:-3511}"
export BR_MAILPIT_UI_PORT="${BR_MAILPIT_UI_PORT:-3512}"
export BR_MAILPIT_SMTP_PORT="${BR_MAILPIT_SMTP_PORT:-3513}"
export BR_TRACKING_DOMAIN="${BR_TRACKING_DOMAIN:-go.example.test}"
# iOS simulator shares the host network: localhost reaches the instance.
export BR_INSTANCE_URL="http://localhost:$BR_APP_PORT"
APP_URL="http://localhost:$BR_APP_PORT"
PACKAGE="network.betterrewards.sample.expo"
METRO_PORT="${BR_METRO_PORT:-8081}"
KEEP="${KEEP:-0}"

if command -v mise >/dev/null 2>&1; then
  mise trust "$EXPO_DIR/.mise.toml" >/dev/null 2>&1 || true
  eval "$(mise env -s bash)"
fi
# A clean Xcode environment: never inherit a DEVELOPER_DIR or shim PATH.
unset DEVELOPER_DIR
export PATH="$(printf '%s' "$PATH" | tr ':' '\n' | grep -v '\.br-local' | paste -sd: -)"

for cmd in maestro xcrun curl pod codesign; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "missing $cmd (see README prerequisites)" >&2; exit 1; }
done
if lsof -nP -iTCP:"$METRO_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Metro port $METRO_PORT is already in use; set BR_METRO_PORT to a free port" >&2
  exit 1
fi

EXPO_PID=""
SIM_UDID=""
SIM_BOOT_STARTED=0

stop_metro() {
  local pid cmd
  for pid in $(lsof -tiTCP:"$METRO_PORT" -sTCP:LISTEN 2>/dev/null || true); do
    cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
    case "$cmd" in
      *"$EXPO_DIR"*) kill "$pid" 2>/dev/null || true ;;
    esac
  done
}

. ./scripts/revenuecat.sh

teardown() {
  rc_disconnect || true
  [ -n "$EXPO_PID" ] && kill "$EXPO_PID" 2>/dev/null || true
  stop_metro || true
  if [ "$SIM_BOOT_STARTED" = "1" ] && [ -n "$SIM_UDID" ]; then
    xcrun simctl shutdown "$SIM_UDID" >/dev/null 2>&1 || true
  fi
  if [ "$KEEP" != "1" ]; then
    ./scripts/local-instance.sh --down >/dev/null 2>&1 || true
  else
    echo "KEEP=1: local instance left running at $APP_URL"
  fi
}
trap teardown EXIT

db() { ./scripts/db.sh "$1" | tr -d ' \r'; }
fail() { echo "FAIL: $1" >&2; exit 1; }
assert_count_ge() {
  local label="$1" actual="$2" min="$3"
  if [ "$actual" -lt "$min" ]; then fail "$label (got count $actual, expected >= $min)"; fi
  echo "PASS $label (count=$actual)"
}
# Maestro does not exit when its driver on the simulator dies, so it gets five minutes.
run_maestro() {
  perl -e 'alarm 300; exec @ARGV' maestro --platform ios --device "$SIM_UDID" test "$@"
}
# The build and a freshly booted simulator keep the machine busy for a few minutes; until then
# opening and closing the app can time out.
wait_idle() {
  for _ in $(seq 1 60); do
    [ "$(sysctl -n vm.loadavg | awk '{ print int($2) }')" -lt "$(($(sysctl -n hw.ncpu) * 2))" ] && return 0
    sleep 5
  done
  echo "the machine is still busy; going on anyway"
}
run_flow() {
  local name="$1"; shift
  echo "== maestro $name"
  run_maestro "$@" "maestro/$name.yaml"
}
# A simulator on a machine still busy from the build can time out opening a URL.
open_url() {
  for _ in 1 2 3; do
    xcrun simctl openurl "$SIM_UDID" "$1" && return 0
    sleep 5
  done
  fail "the simulator did not open $1"
}
wait_health() {
  for _ in $(seq 1 240); do
    curl -fsS -o /dev/null "$APP_URL/api/health" 2>/dev/null && return 0
    sleep 0.5
  done
  fail "instance did not become healthy at $APP_URL/api/health"
}

if [ ! -e node_modules/@betterrewards/expo/package.json ]; then
  echo "== installing dependencies"
  npm install
fi

rc_prepare
echo "== starting the local instance"
./scripts/local-instance.sh

# --- pick / create / boot a simulator ---------------------------------------
echo "== selecting an iPhone simulator"
SIM_UDID="$(xcrun simctl list devices booted 2>/dev/null | sed -n 's/.*(\([0-9A-F-]\{36\}\)).*/\1/p' | head -n 1)"
if [ -z "$SIM_UDID" ]; then
  SIM_UDID="$(xcrun simctl list devices available 2>/dev/null | grep -E 'iPhone' | sed -n 's/.*(\([0-9A-F-]\{36\}\)).*/\1/p' | head -n 1)"
fi
if [ -z "$SIM_UDID" ]; then
  runtime="$(xcrun simctl list runtimes 2>/dev/null | grep -i 'iOS' | sed -n 's/.* - \(com\.apple\.CoreSimulator\.SimRuntime\.iOS-[0-9-]*\).*/\1/p' | tail -n 1)"
  devtype="$(xcrun simctl list devicetypes 2>/dev/null | grep -E 'iPhone' | sed -n 's/.* - \(com\.apple\.CoreSimulator\.SimDeviceType\.iPhone-[^ ]*\).*/\1/p' | head -n 1)"
  if [ -n "$runtime" ] && [ -n "$devtype" ]; then
    echo "== no iPhone simulator found; creating one ($devtype on $runtime)"
    SIM_UDID="$(xcrun simctl create "BR Sample iPhone" "$devtype" "$runtime" 2>/dev/null | tr -d ' \r')"
  fi
fi
[ -n "$SIM_UDID" ] || fail "no iPhone simulator available and none could be created (see README)"
echo "simulator: $SIM_UDID"
if ! xcrun simctl list devices booted 2>/dev/null | grep -q "$SIM_UDID"; then
  SIM_BOOT_STARTED=1
  xcrun simctl boot "$SIM_UDID" || true
fi
xcrun simctl bootstatus "$SIM_UDID" -b >/dev/null 2>&1 || true

# Fresh app state for the first flow.
xcrun simctl uninstall "$SIM_UDID" "$PACKAGE" >/dev/null 2>&1 || true

echo "== prebuild + build/install the debug app (BR_INSTANCE_URL=$BR_INSTANCE_URL)"
npx expo prebuild --clean --no-install --platform ios >/dev/null
echo "== pod install"
(cd ios && pod install >/dev/null 2>&1) || { (cd ios && pod install); fail "pod install failed"; }
# Force the app target to re-package entitlements (a stale empty .xcent from
# an unsigned build otherwise survives into codesign).
rm -rf .br-local/ios-derived/Build/Intermediates.noindex/BRSample.build
echo "== xcodebuild (generic iphonesimulator SDK, ad-hoc signing with entitlements)"
xcodebuild -workspace ios/BRSample.xcworkspace -scheme BRSample -configuration Debug \
  -sdk iphonesimulator -derivedDataPath .br-local/ios-derived \
  CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=YES \
  DEVELOPMENT_TEAM=ABCDE12345 build >/dev/null \
  || { xcodebuild -workspace ios/BRSample.xcworkspace -scheme BRSample -configuration Debug \
       -sdk iphonesimulator -derivedDataPath .br-local/ios-derived \
       CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=YES \
       DEVELOPMENT_TEAM=ABCDE12345 build; fail "xcodebuild failed"; }
APP_PATH=".br-local/ios-derived/Build/Products/Debug-iphonesimulator/BRSample.app"
[ -d "$APP_PATH" ] || fail "built app not found at $APP_PATH"
# The simulator honors the linker-embedded entitlements section
# (BRSample.app-Simulated.xcent), which is what expo-secure-store needs;
# the codesign blob entitlements are empty for ad-hoc simulator builds.
SIMULATED_XCENT=".br-local/ios-derived/Build/Intermediates.noindex/BRSample.build/Debug-iphonesimulator/BRSample.build/BRSample.app-Simulated.xcent"
grep -q "keychain-access-groups" "$SIMULATED_XCENT" \
  || fail "built app is missing the keychain-access-groups entitlement (SecureStore would fail); see README"
echo "PASS built app carries keychain-access-groups entitlement"
xcrun simctl install "$SIM_UDID" "$APP_PATH"

echo "== starting Metro"
nohup npx expo start --dev-client --port "$METRO_PORT" > .br-local/run-ios-expo.log 2>&1 &
EXPO_PID=$!
for _ in $(seq 1 120); do
  kill -0 "$EXPO_PID" 2>/dev/null || { tail -n 40 .br-local/run-ios-expo.log >&2; fail "expo start exited early"; }
  curl -fsS -o /dev/null "http://localhost:$METRO_PORT/status" 2>/dev/null && break
  sleep 2
done
curl -fsS -o /dev/null "http://localhost:$METRO_PORT/status" 2>/dev/null || { tail -n 40 .br-local/run-ios-expo.log >&2; fail "Metro did not come up on $METRO_PORT"; }

echo "== waiting for the machine to settle after the build"
wait_idle
echo "== connecting the dev client"
open_url "brsample://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A$METRO_PORT"
sleep 2
cat > .br-local/connect.yaml <<'YAML'
appId: network.betterrewards.sample.expo
---
- tapOn:
    text: "^Open$"
    optional: true
- extendedWaitUntil:
    visible:
      id: "click-id"
    timeout: 90000
YAML
run_maestro .br-local/connect.yaml >/dev/null \
  || fail "app did not connect to Metro (see .br-local/run-ios-expo.log)"
echo "app installed, connected, and Metro is up"

# --- 1. code.yaml ------------------------------------------------------------
run_flow code
count="$(db "select count(*) from mobile_attribution_tokens t join clicks c on c.id = t.click_id where t.platform = 'ios' and c.code = 'alice' and c.source = 'code'")"
assert_count_ge "DB: (ios, user) bound to alice code attribution" "$count" 1

# --- 2. short link via the custom scheme ------------------------------------
# Universal Links need a real HTTPS site (phase 3), so the simulator test
# opens brsample://?via=bob. captureUrl accepts ?via= on any scheme.
bob_before="$(db "select count(*) from clicks where code = 'bob'")"
open_url "brsample://?via=bob"
run_flow short-link
bob_after="$(db "select count(*) from clicks where code = 'bob'")"
if [ "$bob_after" -le "$bob_before" ]; then fail "DB: no new bob click recorded ($bob_before -> $bob_after)"; fi
echo "PASS DB: new bob click recorded ($bob_before -> $bob_after)"
count="$(db "select count(*) from mobile_attribution_tokens t join clicks c on c.id = t.click_id where t.platform = 'ios' and c.code = 'bob'")"
assert_count_ge "DB: (ios, user) bound to bob click" "$count" 1

# --- 3. referral-param.yaml --------------------------------------------------
click_json="$(curl -fsS -X POST "$APP_URL/api/track/click" -H 'content-type: application/json' -d '{"code":"bob"}')"
param_click="$(printf %s "$click_json" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>process.stdout.write(JSON.parse(d).clickId || ''))")"
[[ "$param_click" =~ ^clk_[0-9a-f]{32}$ ]] || fail "could not create a click for the referral param: $click_json"
open_url "brsample://?betterrewards_referral=$param_click&br_days=30"
run_flow referral-param
count="$(db "select count(*) from mobile_attribution_tokens t where t.platform = 'ios' and t.click_id = '$param_click'")"
assert_count_ge "DB: (ios, user) bound to the betterrewards_referral click" "$count" 1

# --- 4. persist.yaml ---------------------------------------------------------
click_before="$(db "select t.click_id from mobile_attribution_tokens t where t.platform = 'ios' order by t.updated_at desc limit 1")"
run_flow persist
click_after="$(db "select t.click_id from mobile_attribution_tokens t where t.platform = 'ios' order by t.updated_at desc limit 1")"
[ "$click_before" = "$click_after" ] || fail "DB: binding changed across relaunch ($click_before -> $click_after)"
echo "PASS DB: binding unchanged across relaunch ($click_after)"

# --- 5. offline-identify.yaml + offline-refresh.yaml -------------------------
APP_CONTAINER="$(docker ps --filter "label=com.docker.compose.project=br-sample" --filter "label=com.docker.compose.service=app" -q | head -n 1)"
[ -n "$APP_CONTAINER" ] || fail "could not find the instance app container to pause"
bob_users_before="$(db "select count(*) from referred_users u join partners p on p.id = u.partner_id where p.name = 'Bob'")"
echo "== pausing the instance app container (simulator offline equivalent)"
docker pause "$APP_CONTAINER" >/dev/null
run_flow offline-identify
docker unpause "$APP_CONTAINER" >/dev/null
wait_health
run_flow offline-refresh
bob_users_after="$(db "select count(*) from referred_users u join partners p on p.id = u.partner_id where p.name = 'Bob'")"
if [ "$bob_users_after" -le "$bob_users_before" ]; then
  fail "DB: offline identify was not retried after Refresh ($bob_users_before -> $bob_users_after)"
fi
echo "PASS DB: pending identify retried after Refresh ($bob_users_before -> $bob_users_after)"

# --- 6. purchase-params.yaml + appAccountToken mapping -----------------------
run_flow purchase-params
click_id="$(db "select t.click_id from mobile_attribution_tokens t where t.platform = 'ios' order by t.updated_at desc limit 1")"
[ "${#click_id}" -eq 36 ] || fail "DB: ios click id is not 36 chars: $click_id"
node -e "
const { clickIdToAppleAppAccountToken } = require('./node_modules/@betterrewards/expo/dist/cjs/index.js');
const clickId = process.argv[1];
const uuid = clickIdToAppleAppAccountToken(clickId);
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uuid || '')) process.exit(1);
if ('clk_' + uuid.replace(/-/g, '') !== clickId) process.exit(2);
console.log('PASS appAccountToken maps back to click id:', clickId, '->', uuid);
" "$click_id" || fail "clickIdToAppleAppAccountToken does not round-trip $click_id"

# --- 7. sign-out.yaml --------------------------------------------------------
run_flow sign-out
echo "PASS sign-out cleared the local attribution (UI assertions in sign-out.yaml)"

# --- 8. revenuecat-anonymous.yaml + revenuecat-user.yaml ----------------------
rc_run

echo "== run-ios: all flows and DB checks passed"

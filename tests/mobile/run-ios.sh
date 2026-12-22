#!/usr/bin/env bash
# End to end on an iOS simulator: local instance + debug build + Maestro
# flows + DB checks. One argument picks the app: `app-store` tests the
# sample in expo-app-store/, `revenuecat` the one in expo-revenuecat/, `sdk` tests @betterrewards/expo itself with the app
# in tests/mobile/sdk-app/. The per-app steps live in flows-*.sh.
# Tears down the instance (and a simulator it booted) unless KEEP=1.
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

WHICH="${1:-}"

MOBILE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$MOBILE_DIR/../.." && pwd)"
INSTANCE="$ROOT_DIR/scripts/instance.sh"
STATE_DIR="$MOBILE_DIR/.br-local"

case "$WHICH" in
  app-store) APP_DIR="$ROOT_DIR/expo-app-store" FLOWS=store ;;
  revenuecat) APP_DIR="$ROOT_DIR/expo-revenuecat" FLOWS=revenuecat ;;
  sdk) APP_DIR="$ROOT_DIR/tests/mobile/sdk-app" FLOWS=sdk ;;
  *) echo "usage: run-ios.sh <app-store|revenuecat|sdk>" >&2; exit 2 ;;
esac
PLATFORM=ios

# Per-app preparation (SDK test env, or the RevenueCat key check) runs before
# anything is started, so `revenuecat` without its keys stops here.
. "$MOBILE_DIR/flows-$FLOWS.sh"
prepare

mkdir -p "$STATE_DIR"
cd "$APP_DIR"

# iOS simulator shares the host network: localhost reaches the instance.
export BR_INSTANCE_URL="http://localhost:3520"
APP_URL="http://localhost:3520"
PACKAGE="network.betterrewards.sample.expo"
METRO_PORT="${BR_METRO_PORT:-8081}"
KEEP="${KEEP:-0}"

if command -v mise >/dev/null 2>&1; then
  mise trust "$APP_DIR/.mise.toml" >/dev/null 2>&1 || true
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
      *"$APP_DIR"*) kill "$pid" 2>/dev/null || true ;;
    esac
  done
}

teardown() {
  [ -n "$EXPO_PID" ] && kill "$EXPO_PID" 2>/dev/null || true
  stop_metro || true
  if [ "$SIM_BOOT_STARTED" = "1" ] && [ -n "$SIM_UDID" ]; then
    xcrun simctl shutdown "$SIM_UDID" >/dev/null 2>&1 || true
  fi
  if [ "$KEEP" != "1" ]; then
    # instance.sh down also removes the RevenueCat webhook it created.
    "$INSTANCE" down >/dev/null 2>&1 || true
  else
    echo "KEEP=1: local instance left running at $APP_URL"
  fi
}
trap teardown EXIT

db() { "$INSTANCE" sql "$1" | tr -d ' \r'; }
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
  run_maestro "$@" "$MOBILE_DIR/flows/$FLOWS/$name.yaml"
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

echo "== starting the local instance"
"$INSTANCE"
after_instance_start

# --- pick / create / boot a simulator ---------------------------------------
echo "== selecting an iPhone simulator"
SIM_UDID="$(xcrun simctl list devices booted 2>/dev/null | grep -E 'iPhone' | sed -n 's/.*(\([0-9A-F-]\{36\}\)).*/\1/p' | head -n 1 || true)"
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
rm -rf "$STATE_DIR/ios-derived/Build/Intermediates.noindex/BRSample.build"
echo "== xcodebuild (generic iphonesimulator SDK, ad-hoc signing with entitlements)"
xcodebuild -workspace ios/BRSample.xcworkspace -scheme BRSample -configuration Debug \
  -sdk iphonesimulator -derivedDataPath "$STATE_DIR/ios-derived" \
  CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=YES \
  DEVELOPMENT_TEAM=ABCDE12345 build >/dev/null \
  || { xcodebuild -workspace ios/BRSample.xcworkspace -scheme BRSample -configuration Debug \
       -sdk iphonesimulator -derivedDataPath "$STATE_DIR/ios-derived" \
       CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=YES \
       DEVELOPMENT_TEAM=ABCDE12345 build; fail "xcodebuild failed"; }
APP_PATH="$STATE_DIR/ios-derived/Build/Products/Debug-iphonesimulator/BRSample.app"
[ -d "$APP_PATH" ] || fail "built app not found at $APP_PATH"
# The simulator honors the linker-embedded entitlements section
# (BRSample.app-Simulated.xcent), which is what expo-secure-store needs;
# the codesign blob entitlements are empty for ad-hoc simulator builds.
SIMULATED_XCENT="$STATE_DIR/ios-derived/Build/Intermediates.noindex/BRSample.build/Debug-iphonesimulator/BRSample.build/BRSample.app-Simulated.xcent"
grep -q "keychain-access-groups" "$SIMULATED_XCENT" \
  || fail "built app is missing the keychain-access-groups entitlement (SecureStore would fail); see README"
echo "PASS built app carries keychain-access-groups entitlement"
xcrun simctl install "$SIM_UDID" "$APP_PATH"

echo "== starting Metro"
nohup npx expo start --dev-client --port "$METRO_PORT" > "$STATE_DIR/run-ios-expo.log" 2>&1 &
EXPO_PID=$!
for _ in $(seq 1 120); do
  kill -0 "$EXPO_PID" 2>/dev/null || { tail -n 40 "$STATE_DIR/run-ios-expo.log" >&2; fail "expo start exited early"; }
  curl -fsS -o /dev/null "http://localhost:$METRO_PORT/status" 2>/dev/null && break
  sleep 2
done
curl -fsS -o /dev/null "http://localhost:$METRO_PORT/status" 2>/dev/null || { tail -n 40 "$STATE_DIR/run-ios-expo.log" >&2; fail "Metro did not come up on $METRO_PORT"; }

echo "== waiting for the machine to settle after the build"
wait_idle
echo "== connecting the dev client"
open_url "brsample://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A$METRO_PORT"
sleep 2
cat > "$STATE_DIR/connect.yaml" <<YAML
appId: network.betterrewards.sample.expo
---
- tapOn:
    text: "^Open$"
    optional: true
- extendedWaitUntil:
    visible:
      id: "$CONNECT_ID"
    timeout: 90000
YAML
run_maestro "$STATE_DIR/connect.yaml" >/dev/null \
  || fail "app did not connect to Metro (see $STATE_DIR/run-ios-expo.log)"
echo "app installed, connected, and Metro is up"

run_flows

echo "== run-ios $WHICH: all flows and DB checks passed"

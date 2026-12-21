#!/usr/bin/env bash
# Phase 1 end to end: local instance + Android emulator (AVD br-sample) +
# debug build + Maestro flows + DB checks. Tears down the instance (and an
# emulator it started) unless KEEP=1.
set -euo pipefail

EXPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$EXPO_DIR"
mkdir -p .br-local

export BR_APP_PORT="${BR_APP_PORT:-3510}"
export BR_POSTGRES_PORT="${BR_POSTGRES_PORT:-3511}"
export BR_MAILPIT_UI_PORT="${BR_MAILPIT_UI_PORT:-3512}"
export BR_MAILPIT_SMTP_PORT="${BR_MAILPIT_SMTP_PORT:-3513}"
export BR_TRACKING_DOMAIN="${BR_TRACKING_DOMAIN:-go.example.test}"
export BR_INSTANCE_URL="http://10.0.2.2:$BR_APP_PORT"
APP_URL="http://localhost:$BR_APP_PORT"
TRACKING_DOMAIN="$BR_TRACKING_DOMAIN"
PACKAGE="network.betterrewards.sample.expo"
METRO_PORT="${BR_METRO_PORT:-8081}"
KEEP="${KEEP:-0}"

export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"

# JDK 17 from this project's .mise.toml (Gradle must not see the global JDK 25).
if command -v mise >/dev/null 2>&1; then
  mise trust "$EXPO_DIR/.mise.toml" >/dev/null 2>&1 || true
  eval "$(mise env -s bash)"
fi
case "$(java -version 2>&1 | head -n 1)" in
  *'"17'*|*'"17.'*) ;;
  *) echo "expected JDK 17 (via mise), got: $(java -version 2>&1 | head -n 1)" >&2; exit 1 ;;
esac

for cmd in maestro emulator adb avdmanager; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "missing $cmd (see README prerequisites)" >&2; exit 1; }
done
if lsof -nP -iTCP:"$METRO_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Metro port $METRO_PORT is already in use; set BR_METRO_PORT to a free port" >&2
  exit 1
fi

EXPO_PID=""
EMU_STARTED=0
SERIAL=""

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
  if [ -n "$SERIAL" ]; then
    adb -s "$SERIAL" shell cmd connectivity airplane-mode disable >/dev/null 2>&1 || true
  fi
  if [ "$EMU_STARTED" = "1" ] && [ -n "$SERIAL" ]; then
    adb -s "$SERIAL" emu kill >/dev/null 2>&1 || true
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

# This machine's Xcode 27 simctl wrapper hangs forever: the private
# CoreSimulator framework (1174.21) is older than the wrapper expects
# (1215.3), so every `simctl` run first executes `xcodebuild
# -runFirstLaunch`, which never completes headless. Maestro enumerates
# simulators via `simctl list -j` even for Android runs and hangs on it.
# Point DEVELOPER_DIR at a shim whose simctl execs the real framework
# binary directly (same output, no wrapper). No-op on healthy machines
# where the framework binary does not exist at that path.
REAL_SIMCTL="/Library/Developer/PrivateFrameworks/CoreSimulator.framework/Versions/A/Resources/bin/simctl"
SHIM_DIR="$EXPO_DIR/.br-local/simctl-shim"
if [ -x "$REAL_SIMCTL" ]; then
  mkdir -p "$SHIM_DIR/usr/bin"
  printf '#!/bin/sh\nexec %s "$@"\n' "$REAL_SIMCTL" > "$SHIM_DIR/usr/bin/simctl"
  chmod +x "$SHIM_DIR/usr/bin/simctl"
  ln -sf /usr/bin/xcrun "$SHIM_DIR/usr/bin/xcrun"
  ln -sf "$(xcode-select -p)/usr/bin/xcodebuild" "$SHIM_DIR/usr/bin/xcodebuild"
  export DEVELOPER_DIR="$SHIM_DIR"
fi

dismiss_dev_menu_if_open() {
  # Maestro's wake-up MENU keyevent can open the Expo dev menu over the app.
  if adb -s "$SERIAL" shell uiautomator dump /sdcard/br-ui.xml >/dev/null 2>&1 \
    && adb -s "$SERIAL" exec-out cat /sdcard/br-ui.xml 2>/dev/null | grep -q "Toggle performance monitor"; then
    echo "== dismissing the Expo dev menu"
    adb -s "$SERIAL" shell input keyevent 4 >/dev/null 2>&1 || true
    sleep 1
  fi
}

# Maestro does not always exit when it loses the device, so it gets five minutes.
run_maestro() {
  perl -e 'alarm 300; exec @ARGV' maestro --platform android --device "$SERIAL" test "$@"
}
run_flow() {
  local name="$1"; shift
  echo "== maestro $name"
  adb -s "$SERIAL" reverse "tcp:$METRO_PORT" "tcp:$METRO_PORT" >/dev/null 2>&1 || true
  dismiss_dev_menu_if_open
  # One retry for transient adb-server dropouts ("device not found/offline"
  # from Maestro's dadb layer, not app assertion failures).
  if run_maestro "$@" "maestro/$name.yaml"; then
    return 0
  fi
  echo "== maestro $name failed; retrying once after adb reconnect"
  adb wait-for-device >/dev/null 2>&1 || true
  adb -s "$SERIAL" reverse "tcp:$METRO_PORT" "tcp:$METRO_PORT" >/dev/null 2>&1 || true
  dismiss_dev_menu_if_open
  sleep 3
  run_maestro "$@" "maestro/$name.yaml"
}

if [ ! -e node_modules/@betterrewards/expo/package.json ]; then
  echo "== installing dependencies"
  npm install
fi

rc_prepare
echo "== starting the local instance"
./scripts/local-instance.sh

# --- boot the emulator -------------------------------------------------------
SERIAL="$(adb devices | awk '$2 == "device" && $1 ~ /^emulator-/ { print $1; exit }')"
if [ -z "$SERIAL" ]; then
  if ! avdmanager list avd 2>/dev/null | grep -q "Name: br-sample"; then
    echo "AVD br-sample does not exist; create it first (see README)" >&2
    exit 1
  fi
  echo "== booting AVD br-sample"
  nohup emulator -avd br-sample -no-window -no-audio -no-boot-anim -no-snapshot-save \
    > .br-local/emulator.log 2>&1 &
  EMU_STARTED=1
  adb wait-for-device
  SERIAL="$(adb devices | awk '$2 == "device" && $1 ~ /^emulator-/ { print $1; exit }')"
fi
echo "== waiting for $SERIAL to finish booting"
for _ in $(seq 1 300); do
  [ "$(adb -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && break
  sleep 2
done
[ "$(adb -s "$SERIAL" shell getprop sys.boot_completed | tr -d '\r')" = "1" ] || fail "emulator did not boot"
sleep 3
# A previous interrupted run may have left airplane mode on.
adb -s "$SERIAL" shell cmd connectivity airplane-mode disable >/dev/null 2>&1 || true
adb -s "$SERIAL" shell svc wifi enable >/dev/null 2>&1 || true
adb -s "$SERIAL" shell svc data enable >/dev/null 2>&1 || true
sleep 3
# Keep the screen awake: a sleeping screen makes Maestro wake it with a MENU
# keyevent, which opens the Expo dev menu over the app.
adb -s "$SERIAL" shell settings put system screen_off_timeout 2147483647 >/dev/null 2>&1 || true
adb -s "$SERIAL" shell svc power stayon true >/dev/null 2>&1 || true
adb -s "$SERIAL" reverse "tcp:$METRO_PORT" "tcp:$METRO_PORT" >/dev/null 2>&1 || true

# Fresh app state for the first flow.
if adb -s "$SERIAL" shell pm path "$PACKAGE" >/dev/null 2>&1; then
  adb -s "$SERIAL" shell pm clear "$PACKAGE" >/dev/null 2>&1 || true
fi

echo "== prebuild + build/install the debug app (BR_INSTANCE_URL=$BR_INSTANCE_URL)"
npx expo prebuild --clean --no-install --platform android >/dev/null
# Serve Metro to the emulator over adb reverse (127.0.0.1): the loopback
# tunnel survives airplane mode, which the offline-identify flow needs,
# while the instance at 10.0.2.2 stays unreachable in airplane mode.
export REACT_NATIVE_PACKAGER_HOSTNAME=127.0.0.1
nohup npx expo run:android --port "$METRO_PORT" > .br-local/run-android-expo.log 2>&1 &
EXPO_PID=$!
for _ in $(seq 1 450); do
  kill -0 "$EXPO_PID" 2>/dev/null || { tail -n 80 .br-local/run-android-expo.log >&2; fail "expo run:android exited early"; }
  if curl -fsS -o /dev/null "http://localhost:$METRO_PORT/status" 2>/dev/null \
    && [ -n "$(adb -s "$SERIAL" shell pidof "$PACKAGE" 2>/dev/null)" ]; then
    break
  fi
  sleep 2
done
curl -fsS -o /dev/null "http://localhost:$METRO_PORT/status" 2>/dev/null || { tail -n 80 .br-local/run-android-expo.log >&2; fail "Metro did not come up on $METRO_PORT"; }
echo "app installed and Metro is up"

# --- 1. code.yaml ------------------------------------------------------------
run_flow code
count="$(db "select count(*) from mobile_attribution_tokens t join clicks c on c.id = t.click_id where t.platform = 'android' and c.code = 'alice' and c.source = 'code'")"
assert_count_ge "DB: (android, user) bound to alice code attribution" "$count" 1
count="$(db "select count(*) from referred_users u join partners p on p.id = u.partner_id where p.name = 'Alice'")"
assert_count_ge "DB: alice counts the user" "$count" 1

# --- 2. short-link.yaml ------------------------------------------------------
bob_before="$(db "select count(*) from clicks where code = 'bob'")"
adb -s "$SERIAL" shell pm set-app-links --package "$PACKAGE" 2 "$TRACKING_DOMAIN" \
  || adb -s "$SERIAL" shell pm set-app-links --user 0 --package "$PACKAGE" 2 "$TRACKING_DOMAIN" \
  || echo "WARN: could not force-verify App Links; trying the VIEW intent anyway"
adb -s "$SERIAL" shell am start -a android.intent.action.VIEW -d "https://$TRACKING_DOMAIN/bob" >/dev/null
run_flow short-link
bob_after="$(db "select count(*) from clicks where code = 'bob'")"
if [ "$bob_after" -le "$bob_before" ]; then fail "DB: no new bob click recorded ($bob_before -> $bob_after)"; fi
echo "PASS DB: new bob click recorded ($bob_before -> $bob_after)"
count="$(db "select count(*) from mobile_attribution_tokens t join clicks c on c.id = t.click_id where t.platform = 'android' and c.code = 'bob'")"
assert_count_ge "DB: (android, user) bound to bob click" "$count" 1

# --- 3. persist.yaml ---------------------------------------------------------
click_before="$(db "select t.click_id from mobile_attribution_tokens t where t.platform = 'android' order by t.updated_at desc limit 1")"
run_flow persist
click_after="$(db "select t.click_id from mobile_attribution_tokens t where t.platform = 'android' order by t.updated_at desc limit 1")"
[ "$click_before" = "$click_after" ] || fail "DB: binding changed across relaunch ($click_before -> $click_after)"
echo "PASS DB: binding unchanged across relaunch ($click_after)"

# --- 4. offline-identify.yaml + offline-refresh.yaml -------------------------
bob_users_before="$(db "select count(*) from referred_users u join partners p on p.id = u.partner_id where p.name = 'Bob'")"
adb -s "$SERIAL" shell cmd connectivity airplane-mode enable >/dev/null 2>&1 \
  || { adb -s "$SERIAL" shell svc wifi disable; adb -s "$SERIAL" shell svc data disable; }
sleep 3
run_flow offline-identify
adb -s "$SERIAL" shell cmd connectivity airplane-mode disable >/dev/null 2>&1 \
  || { adb -s "$SERIAL" shell svc wifi enable; adb -s "$SERIAL" shell svc data enable; }
for _ in $(seq 1 30); do
  adb -s "$SERIAL" shell ping -c 1 -W 2 10.0.2.2 >/dev/null 2>&1 && break
  sleep 2
done
run_flow offline-refresh
bob_users_after="$(db "select count(*) from referred_users u join partners p on p.id = u.partner_id where p.name = 'Bob'")"
if [ "$bob_users_after" -le "$bob_users_before" ]; then
  fail "DB: offline identify was not retried after Refresh ($bob_users_before -> $bob_users_after)"
fi
echo "PASS DB: pending identify retried after Refresh ($bob_users_before -> $bob_users_after)"

# --- 5. purchase-params.yaml -------------------------------------------------
run_flow purchase-params
click_id="$(db "select t.click_id from mobile_attribution_tokens t where t.platform = 'android' order by t.updated_at desc limit 1")"
[ "${#click_id}" -eq 36 ] || fail "DB: android click id is not 36 chars: $click_id"
echo "PASS DB: android click id is 36 chars ($click_id)"

# --- 6. install-referrer.yaml ------------------------------------------------
click_json="$(curl -fsS -X POST "$APP_URL/api/track/click" -H 'content-type: application/json' -d '{"code":"alice"}')"
referrer_click="$(printf %s "$click_json" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>process.stdout.write(JSON.parse(d).clickId || ''))")"
[[ "$referrer_click" =~ ^clk_[0-9a-f]{32}$ ]] || fail "could not create a click for the referrer: $click_json"
run_flow install-referrer --env "REFERRER=betterrewards_referral=$referrer_click&via=alice&br_days=30"
count="$(db "select count(*) from mobile_attribution_tokens t where t.platform = 'android' and t.click_id = '$referrer_click'")"
assert_count_ge "DB: (android, new user) bound to the referrer click" "$count" 1

# --- 7. sign-out.yaml --------------------------------------------------------
run_flow sign-out
echo "PASS sign-out cleared the local attribution (UI assertions in sign-out.yaml)"

# --- 8. revenuecat-anonymous.yaml + revenuecat-user.yaml ----------------------
rc_run

echo "== run-android: all flows and DB checks passed"

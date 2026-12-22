#!/usr/bin/env bash
# End to end on an Android emulator (AVD br-sample): local instance + debug
# build + Maestro flows + DB checks. One argument picks the app: `google-play`
# tests the sample in expo-google-play/, `revenuecat` the one in expo-revenuecat/, `sdk` tests @betterrewards/expo itself
# with the app in tests/mobile/sdk-app/. The per-app steps live in
# flows-*.sh. Tears down the instance (and an emulator it started)
# unless KEEP=1.
set -euo pipefail

WHICH="${1:-}"

MOBILE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$MOBILE_DIR/../.." && pwd)"
INSTANCE="$ROOT_DIR/scripts/instance.sh"
STATE_DIR="$MOBILE_DIR/.br-local"

case "$WHICH" in
  google-play) APP_DIR="$ROOT_DIR/expo-google-play" FLOWS=store ;;
  revenuecat) APP_DIR="$ROOT_DIR/expo-revenuecat" FLOWS=revenuecat ;;
  sdk) APP_DIR="$ROOT_DIR/tests/mobile/sdk-app" FLOWS=sdk ;;
  *) echo "usage: run-android.sh <google-play|revenuecat|sdk>" >&2; exit 2 ;;
esac
PLATFORM=android

# Per-app preparation (SDK test env, or the RevenueCat key check) runs before
# anything is started, so `revenuecat` without its keys stops here.
. "$MOBILE_DIR/flows-$FLOWS.sh"
prepare

mkdir -p "$STATE_DIR"
cd "$APP_DIR"

export BR_INSTANCE_URL="http://10.0.2.2:3520"
APP_URL="http://localhost:3520"
TRACKING_DOMAIN="${BR_TRACKING_DOMAIN:-}"
PACKAGE="network.betterrewards.sample.expo"
METRO_PORT="${BR_METRO_PORT:-8081}"
KEEP="${KEEP:-0}"

export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"

# JDK 17 from this project's .mise.toml (Gradle must not see the global JDK 25).
if command -v mise >/dev/null 2>&1; then
  mise trust "$APP_DIR/.mise.toml" >/dev/null 2>&1 || true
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
      *"$APP_DIR"*) kill "$pid" 2>/dev/null || true ;;
    esac
  done
}

teardown() {
  [ -n "$EXPO_PID" ] && kill "$EXPO_PID" 2>/dev/null || true
  stop_metro || true
  if [ -n "$SERIAL" ]; then
    adb -s "$SERIAL" shell cmd connectivity airplane-mode disable >/dev/null 2>&1 || true
  fi
  if [ "$EMU_STARTED" = "1" ] && [ -n "$SERIAL" ]; then
    adb -s "$SERIAL" emu kill >/dev/null 2>&1 || true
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

# This machine's Xcode 27 simctl wrapper hangs forever: the private
# CoreSimulator framework (1174.21) is older than the wrapper expects
# (1215.3), so every `simctl` run first executes `xcodebuild
# -runFirstLaunch`, which never completes headless. Maestro enumerates
# simulators via `simctl list -j` even for Android runs and hangs on it.
# Point DEVELOPER_DIR at a shim whose simctl execs the real framework
# binary directly (same output, no wrapper). No-op on healthy machines
# where the framework binary does not exist at that path.
REAL_SIMCTL="/Library/Developer/PrivateFrameworks/CoreSimulator.framework/Versions/A/Resources/bin/simctl"
SHIM_DIR="$STATE_DIR/simctl-shim"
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
  if run_maestro "$@" "$MOBILE_DIR/flows/$FLOWS/$name.yaml"; then
    return 0
  fi
  echo "== maestro $name failed; retrying once after adb reconnect"
  adb wait-for-device >/dev/null 2>&1 || true
  adb -s "$SERIAL" reverse "tcp:$METRO_PORT" "tcp:$METRO_PORT" >/dev/null 2>&1 || true
  dismiss_dev_menu_if_open
  sleep 3
  run_maestro "$@" "$MOBILE_DIR/flows/$FLOWS/$name.yaml"
}

if [ ! -e node_modules/@betterrewards/expo/package.json ]; then
  echo "== installing dependencies"
  npm install
fi

echo "== starting the local instance"
"$INSTANCE"
after_instance_start

# --- boot the emulator -------------------------------------------------------
SERIAL="$(adb devices | awk '$2 == "device" && $1 ~ /^emulator-/ { print $1; exit }')"
if [ -z "$SERIAL" ]; then
  if ! avdmanager list avd 2>/dev/null | grep -q "Name: br-sample"; then
    echo "AVD br-sample does not exist; create it first (see README)" >&2
    exit 1
  fi
  echo "== booting AVD br-sample"
  nohup emulator -avd br-sample -no-window -no-audio -no-boot-anim -no-snapshot-save \
    > "$STATE_DIR/emulator.log" 2>&1 &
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
node "$MOBILE_DIR/consume-menu-key.mjs"
# Serve Metro to the emulator over adb reverse (127.0.0.1): the loopback
# tunnel survives airplane mode, which the offline-identify flow needs,
# while the instance at 10.0.2.2 stays unreachable in airplane mode.
export REACT_NATIVE_PACKAGER_HOSTNAME=127.0.0.1
nohup npx expo run:android --port "$METRO_PORT" > "$STATE_DIR/run-android-expo.log" 2>&1 &
EXPO_PID=$!
for _ in $(seq 1 450); do
  kill -0 "$EXPO_PID" 2>/dev/null || { tail -n 80 "$STATE_DIR/run-android-expo.log" >&2; fail "expo run:android exited early"; }
  if curl -fsS -o /dev/null "http://localhost:$METRO_PORT/status" 2>/dev/null \
    && [ -n "$(adb -s "$SERIAL" shell pidof "$PACKAGE" 2>/dev/null)" ]; then
    break
  fi
  sleep 2
done
curl -fsS -o /dev/null "http://localhost:$METRO_PORT/status" 2>/dev/null || { tail -n 80 "$STATE_DIR/run-android-expo.log" >&2; fail "Metro did not come up on $METRO_PORT"; }
echo "app installed and Metro is up"

run_flows

echo "== run-android $WHICH: all flows and DB checks passed"

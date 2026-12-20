#!/usr/bin/env bash
# Installs @betterrewards/expo into this app.
#
#   BR_SDK=local (default)  pack the SDK from the main repo into a tarball and
#                           install that tarball. The SDK is built in a temp
#                           copy, so no tracked file in the main repo changes.
#   BR_SDK=npm              install the published package from npm instead.
#
# The main repo location defaults to the sibling checkout and can be overridden
# with BR_MAIN_REPO.
set -euo pipefail

EXPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# The main repo, checked out next to this one (override with BR_MAIN_REPO).
MAIN_REPO="${BR_MAIN_REPO:-$EXPO_DIR/../../betterrewards}"
SDK_DIR="$MAIN_REPO/plugins/clients/expo"
MODE="${BR_SDK:-local}"

cd "$EXPO_DIR"

if [ "$MODE" = "npm" ]; then
  echo "== installing @betterrewards/expo from npm"
  npm install @betterrewards/expo
  exit 0
fi

if [ "$MODE" != "local" ]; then
  echo "BR_SDK must be 'local' or 'npm' (got: $MODE)" >&2
  exit 1
fi

if [ ! -d "$SDK_DIR" ]; then
  echo "SDK not found at $SDK_DIR (set BR_MAIN_REPO to the main repo checkout)" >&2
  exit 1
fi

OUT_DIR="$EXPO_DIR/.br-sdk"
mkdir -p "$OUT_DIR"
BUILD_ROOT="$(mktemp -d)"
trap 'rm -rf "$BUILD_ROOT"' EXIT
# Mirror the workspace layout (plugins/clients/expo under a root with
# tsconfig.base.json): the SDK tsconfigs extend ../../../tsconfig.base.json
# and resolve pnpm-store packages by relative depth, so a flat temp copy
# of just the package cannot build. Only the root tsconfig is copied.
BUILD_DIR="$BUILD_ROOT/plugins/clients/expo"
mkdir -p "$BUILD_DIR"
cp "$MAIN_REPO/tsconfig.base.json" "$BUILD_ROOT/tsconfig.base.json"

echo "== copying SDK sources to a temp build dir"
rsync -a --exclude node_modules --exclude dist "$SDK_DIR/" "$BUILD_DIR/"
mkdir -p "$BUILD_DIR/node_modules/@types"
ln -s "$(node -p "require('fs').realpathSync('$SDK_DIR/node_modules/react')")" "$BUILD_DIR/node_modules/react"
ln -s "$(node -p "require('fs').realpathSync('$SDK_DIR/node_modules/@types/react')")" "$BUILD_DIR/node_modules/@types/react"

echo "== building the SDK (same steps as its scripts/build.mjs)"
(
  cd "$BUILD_DIR"
  "$SDK_DIR/node_modules/.bin/tsc" -p tsconfig.esm.json
  "$SDK_DIR/node_modules/.bin/tsc" -p tsconfig.cjs.json
  "$SDK_DIR/node_modules/.bin/tsc" -p tsconfig.plugin.json
  printf '{\n  "type": "module"\n}\n' > dist/esm/package.json
  printf '{\n  "type": "commonjs"\n}\n' > dist/cjs/package.json
  printf '{\n  "type": "commonjs"\n}\n' > dist/plugin/package.json
)

echo "== packing the tarball into .br-sdk/"
(cd "$BUILD_DIR" && npm pack --pack-destination "$OUT_DIR" >/dev/null)
TGZ="$(ls -t "$OUT_DIR"/betterrewards-expo-*.tgz | head -n 1)"
echo "packed: $TGZ"
tar -tzf "$TGZ" | grep -q 'package/dist/plugin/index.js' || {
  echo "tarball is missing dist/plugin/index.js" >&2
  exit 1
}
tar -tzf "$TGZ" | grep -q 'package/android/build.gradle' || {
  echo "tarball is missing android/build.gradle" >&2
  exit 1
}

echo "== installing the tarball"
npm install --save-exact "$TGZ"
echo "installed @betterrewards/expo from $TGZ"

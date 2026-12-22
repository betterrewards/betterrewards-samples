# Mobile tests

An app is built, installed on a simulator or emulator, bought through with
Maestro flows, and the database is checked after each step. Both scripts take
one argument: `app-store` (iOS), `google-play` (Android) and `revenuecat` test
the sample in [`../../expo-app-store`](../../expo-app-store),
[`../../expo-google-play`](../../expo-google-play) or
[`../../expo-revenuecat`](../../expo-revenuecat); `sdk` tests
`@betterrewards/expo` itself with the app in [`sdk-app`](sdk-app).

```sh
tests/mobile/run-ios.sh app-store       # or: revenuecat, sdk
tests/mobile/run-android.sh google-play # or: revenuecat, sdk
```

Without an argument (or with any other) a script prints its usage and stops.
State for a run (logs, the iOS build's derived data, the Android `simctl`
shim, the connect flow) goes in `.br-local/` here, which is gitignored. Set
`KEEP=1` to leave the instance (and a booted simulator/emulator) running
afterwards; otherwise the instance is torn down at the end, which also removes
the RevenueCat webhook `instance.sh` created.

## Prerequisites

Toolchain (macOS, Apple Silicon):

- **Node** (via mise or otherwise) and npm. The apps are npm projects with
  their own `package-lock.json`; none is part of a pnpm workspace.
- **JDK 17**, pinned per app: each app's `.mise.toml` sets `java = "17"` and
  the scripts activate it with `mise env`. Gradle/React Native must not run on
  a newer JDK. One-time: `mise install` in the app directory.
- **Docker**, for the shared local instance
  ([`../../scripts/instance.sh`](../../scripts/instance.sh)): the main repo checked out
  next to this repo (override with `BR_MAIN_REPO`). The first run builds its
  image.
- **Android SDK + emulator**: `brew install --cask android-commandlinetools`,
  then with `ANDROID_HOME=/opt/homebrew/share/android-commandlinetools`:

  ```sh
  sdkmanager "platform-tools" "emulator" "platforms;android-35" \
    "build-tools;35.0.0" "system-images;android-35;google_apis;arm64-v8a"
  avdmanager create avd -n br-sample -k "system-images;android-35;google_apis;arm64-v8a" -d pixel_6
  ```

  The Android script defaults `ANDROID_HOME` to that Homebrew path; export your
  own `ANDROID_HOME` if you installed the SDK elsewhere (for example
  `~/Library/Android/sdk`).
- **Maestro**: `brew tap mobile-dev-inc/tap && brew trust mobile-dev-inc/tap && brew install --formula mobile-dev-inc/tap/maestro`
  (the formula, not the cask, provides the `maestro` CLI on PATH).
- **CocoaPods** (iOS builds): `brew install cocoapods`.
- **Xcode** with an iOS simulator runtime + an iPhone simulator. Xcode's first
  launch must be complete (`xcodebuild -checkFirstLaunchStatus` exits 0); on a
  fresh Xcode 27 install the CoreSimulator framework is older than xcodebuild
  expects until first launch runs (it needs an admin-approved dialog), and if
  no simulator runtime is present download it with
  `xcodebuild -downloadPlatform iOS`.

For `revenuecat` only: `EXPO_PUBLIC_REVENUECAT_API_KEY` (a Test Store key),
`REVENUECAT_V2_SECRET_KEY` and `REVENUECAT_PROJECT_ID`, in `expo-revenuecat/.env.local`
or the environment (see `expo-revenuecat/.env.example`). Without any of them the
script stops with a message naming the missing one, before starting anything. The Test Store needs
the subscription `monthly` and the non-consumable `lifetime`.

## What each flow covers

`sdk` ([`flows/sdk`](flows/sdk), the app in `tests/mobile/sdk-app`):

1. `code` — New user → type `alice` → Apply → `ok`, partner Alice, 20%
   discount shown. DB: `(platform, userId)` bound to an alice `code` click.
2. `short-link` — Android force-verifies App Links and opens
   `https://go.example.test/bob`; iOS opens `brsample://?via=bob` (Universal
   Links need a real HTTPS site). DB: a new bob click, bound to the user.
3. `referral-param` (iOS) — opens `brsample://?betterrewards_referral=<clk id>`;
   DB: the user bound to that click.
4. `persist` — kill + relaunch; click id, partner and user id unchanged (the
   script also compares the DB binding before/after).
5. `offline-identify` / `offline-refresh` — with the network off, Identify
   fails with `network_error`; network back on → Refresh retries the pending
   identify. DB: Bob's referred-user count increases.
6. `purchase-params` — `getGooglePlayObfuscatedAccountId()` returns the
   36-char click id, `getAppleAppAccountToken()` a valid UUID, offer id
   `sample-offer`; iOS also checks the token maps back to the click id.
7. `install-referrer` (Android) — pastes a Play-style referrer string carrying
   a real click id into `captureInstallReferrer(raw)`; DB: `(android, user)`
   bound to that exact click.
8. `sign-out` — `clearAttribution()` clears click id and partner.

`revenuecat` ([`flows/revenuecat`](flows/revenuecat), the sample in
[`../../expo-revenuecat`](../../expo-revenuecat/README.md)):

1. `without-account` — enter `alice`, buy as RevenueCat's anonymous customer;
   then the partner's newest commission from a RevenueCat billing event must
   be `earning <n> pending`.
2. `with-account` — sign in (a random user id), enter `bob`, buy as that
   customer; then Bob's newest RevenueCat commission must be
   `earning <n> pending`.
3. `buy-once` — the same user buys the one-time product; Bob must have a
   commission from a `NON_RENEWING_PURCHASE` event.

`app-store` and `google-play` ([`flows/store`](flows/store)) need no store account and stop before
buying:

1. `without-account` — enter `alice`; the purchase would carry the referral (a UUID on iOS, the
   click id on Android), and the store answers for both products, with a price or why there is none.
2. `with-account` — sign in, enter `bob`; the purchase would carry the user id. DB: that user is
   bound to Bob's code.

The purchase itself is tested by hand, as in the sample's README ("Run this sample"): without and with
an account, and a subscription and a one-time purchase.

## Environment notes

- Both scripts start the shared instance with
  [`../../scripts/instance.sh`](../../scripts/instance.sh)
  (compose project `br-samples`, ports 3520–3523) and query it with
  `instance.sh sql`. `sdk` starts it with `BR_TUNNEL_URL=none` and
  `BR_TRACKING_DOMAIN=go.example.test`, then applies the discount and store
  offers the flows expect to the seeded program with one SQL update (the
  shared seed no longer sets them). `revenuecat` leaves the tunnel to
  `instance.sh`, which opens a Cloudflare tunnel and connects RevenueCat from
  the keys above — **the local instance is publicly reachable while it runs**.
- iOS reaches the instance at `http://localhost:3520`; the Android emulator
  reaches the host at `http://10.0.2.2:3520`, so Android builds prebuild with
  `BR_INSTANCE_URL=http://10.0.2.2:3520`. Changing the env needs a fresh
  prebuild, which is why the scripts prebuild first.
- Expo SDK 58's React Native template compiles against API 37, so the Android
  build also needs `platforms;android-37.0` + `build-tools;37.0.0` in the SDK
  (the API 35 image above is for the emulator itself).
- Debug builds may use plain HTTP to the local instance (and Metro): the apps'
  config plugins write a cleartext `network_security_config.xml` into the
  **debug** source set only, so release builds keep the platform default.
- Offline means different things per platform: airplane mode on Android
  (Metro is served over `adb reverse`, so the dev client still reloads its
  bundle while the instance at `10.0.2.2` stays unreachable), and pausing the
  instance's app container on iOS (the simulator has no radios to switch).
- Two machine quirks are worked around in the scripts: Maestro gets a
  `simctl` shim via `DEVELOPER_DIR` when the private-framework binary exists
  (Maestro enumerates iOS simulators via `simctl list -j` even for Android
  runs, and the stock wrapper can hang on Xcode first-launch checks); and `consume-menu-key.mjs`
  makes the prebuilt Android app ignore `KEYCODE_MENU`,
  because Maestro's wake-up MENU keyevent otherwise opens the RN dev menu over
  the app. Flows also tap an optional "Reload"/"Continue" if a dev-menu sheet
  is present, and swipe to sections below the fold (RN ScrollView children
  off-screen are absent from the accessibility hierarchy until scrolled into
  view).
- The iOS build is `expo prebuild` + `pod install` + `xcodebuild` for the
  generic `iphonesimulator` SDK (not `expo run:ios`): on this machine's
  Xcode 27, simulator *destinations* are unavailable until first launch
  completes, and the generic-SDK build plus `simctl install` performs the
  same steps. Signing uses an ad-hoc identity with a fixed
  `DEVELOPMENT_TEAM=ABCDE12345` so the generated entitlements (associated
  domains + keychain access group) are embedded; without them
  expo-secure-store fails with "A required entitlement is not present" in
  unsigned simulator builds. The script verifies the embedded entitlements,
  starts Metro (`expo start --dev-client`), and connects the dev client via a
  `brsample://expo-development-client/` URL (tapping the SpringBoard "Open"
  prompt through Maestro). After the build the script also waits for the
  machine to settle before opening the app, and every Maestro run gets a
  five-minute timeout (Maestro does not exit when its driver dies).
- `BR_METRO_PORT` picks the Metro port (default 8081); the scripts stop with
  a message if it is already in use.

# SDK flows for run-ios.sh / run-android.sh (sourced, not run). Tests
# @betterrewards/expo itself with the app in _internal/tests/expo-sdk-app. The platform
# scripts provide $PLATFORM (ios|android), db, fail, assert_count_ge, run_flow
# and, on iOS, open_url and wait_health; on Android, adb, $SERIAL and
# $TRACKING_DOMAIN.

# What the iOS connect step waits for on this app's first screen.
CONNECT_ID="click-id"

prepare() {
  # No tunnel: the shared instance needs none for these flows, and the SDK
  # tests use a fake short-link domain.
  export BR_TUNNEL_URL=none
  export BR_TRACKING_DOMAIN=go.example.test
}

after_instance_start() {
  # The shared instance seeds a 20% program with partners alice/bob, but the
  # SDK flows expect the default program to also give customers 20% off
  # forever and store offers named sample-offer (the old sample seed values).
  db "update programs set discount_bps = 2000, coupon_duration = 'forever',
    app_store_offer_id = 'sample-offer', google_play_offer_id = 'sample-offer',
    app_links = true where id = 'prg_br_sample'" >/dev/null
}

run_flows() {
  # --- 1. code.yaml ------------------------------------------------------------
  run_flow code
  count="$(db "select count(*) from mobile_attribution_tokens t join clicks c on c.id = t.click_id where t.platform = '$PLATFORM' and c.code = 'alice' and c.source = 'code'")"
  assert_count_ge "DB: ($PLATFORM, user) bound to alice code attribution" "$count" 1
  if [ "$PLATFORM" = "android" ]; then
    count="$(db "select count(*) from referred_users u join partners p on p.id = u.partner_id where p.name = 'Alice'")"
    assert_count_ge "DB: alice counts the user" "$count" 1
  fi

  # --- 2. short-link.yaml ------------------------------------------------------
  bob_before="$(db "select count(*) from clicks where code = 'bob'")"
  if [ "$PLATFORM" = "android" ]; then
    adb -s "$SERIAL" shell pm set-app-links --package "$PACKAGE" 2 "$TRACKING_DOMAIN" \
      || adb -s "$SERIAL" shell pm set-app-links --user 0 --package "$PACKAGE" 2 "$TRACKING_DOMAIN" \
      || echo "WARN: could not force-verify App Links; trying the VIEW intent anyway"
    adb -s "$SERIAL" shell am start -a android.intent.action.VIEW -d "https://$TRACKING_DOMAIN/bob" >/dev/null
  else
    # Universal Links need a real HTTPS site, so the simulator test opens
    # brsample://?via=bob. captureUrl accepts ?via= on any scheme.
    open_url "brsample://?via=bob"
  fi
  run_flow short-link
  bob_after="$(db "select count(*) from clicks where code = 'bob'")"
  if [ "$bob_after" -le "$bob_before" ]; then fail "DB: no new bob click recorded ($bob_before -> $bob_after)"; fi
  echo "PASS DB: new bob click recorded ($bob_before -> $bob_after)"
  count="$(db "select count(*) from mobile_attribution_tokens t join clicks c on c.id = t.click_id where t.platform = '$PLATFORM' and c.code = 'bob'")"
  assert_count_ge "DB: ($PLATFORM, user) bound to bob click" "$count" 1

  # --- 3. referral-param.yaml (iOS only) ---------------------------------------
  if [ "$PLATFORM" = "ios" ]; then
    click_json="$(curl -fsS -X POST "$APP_URL/api/track/click" -H 'content-type: application/json' -d '{"code":"bob"}')"
    param_click="$(printf %s "$click_json" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>process.stdout.write(JSON.parse(d).clickId || ''))")"
    [[ "$param_click" =~ ^clk_[0-9a-f]{32}$ ]] || fail "could not create a click for the referral param: $click_json"
    open_url "brsample://?betterrewards_referral=$param_click&br_days=30"
    run_flow referral-param
    count="$(db "select count(*) from mobile_attribution_tokens t where t.platform = 'ios' and t.click_id = '$param_click'")"
    assert_count_ge "DB: (ios, user) bound to the betterrewards_referral click" "$count" 1
  fi

  # --- 4. persist.yaml ---------------------------------------------------------
  click_before="$(db "select t.click_id from mobile_attribution_tokens t where t.platform = '$PLATFORM' order by t.updated_at desc limit 1")"
  run_flow persist
  click_after="$(db "select t.click_id from mobile_attribution_tokens t where t.platform = '$PLATFORM' order by t.updated_at desc limit 1")"
  [ "$click_before" = "$click_after" ] || fail "DB: binding changed across relaunch ($click_before -> $click_after)"
  echo "PASS DB: binding unchanged across relaunch ($click_after)"

  # --- 5. offline-identify.yaml + offline-refresh.yaml -------------------------
  bob_users_before="$(db "select count(*) from referred_users u join partners p on p.id = u.partner_id where p.name = 'Bob'")"
  if [ "$PLATFORM" = "ios" ]; then
    # The simulator has no radios to switch, so pause the instance's app
    # container (compose project br-samples) as the offline equivalent.
    app_container="$(docker ps --filter "label=com.docker.compose.project=br-samples" --filter "label=com.docker.compose.service=app" -q | head -n 1)"
    [ -n "$app_container" ] || fail "could not find the instance app container to pause"
    echo "== pausing the instance app container (simulator offline equivalent)"
    docker pause "$app_container" >/dev/null
    run_flow offline-identify
    docker unpause "$app_container" >/dev/null
    wait_health
  else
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
  fi
  run_flow offline-refresh
  bob_users_after="$(db "select count(*) from referred_users u join partners p on p.id = u.partner_id where p.name = 'Bob'")"
  if [ "$bob_users_after" -le "$bob_users_before" ]; then
    fail "DB: offline identify was not retried after Refresh ($bob_users_before -> $bob_users_after)"
  fi
  echo "PASS DB: pending identify retried after Refresh ($bob_users_before -> $bob_users_after)"

  # --- 6. purchase-params.yaml ---------------------------------------------------
  run_flow purchase-params
  click_id="$(db "select t.click_id from mobile_attribution_tokens t where t.platform = '$PLATFORM' order by t.updated_at desc limit 1")"
  [ "${#click_id}" -eq 36 ] || fail "DB: $PLATFORM click id is not 36 chars: $click_id"
  if [ "$PLATFORM" = "ios" ]; then
    node -e "
const { clickIdToAppleAppAccountToken } = require('./node_modules/@betterrewards/expo/dist/cjs/index.js');
const clickId = process.argv[1];
const uuid = clickIdToAppleAppAccountToken(clickId);
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uuid || '')) process.exit(1);
if ('clk_' + uuid.replace(/-/g, '') !== clickId) process.exit(2);
console.log('PASS appAccountToken maps back to click id:', clickId, '->', uuid);
" "$click_id" || fail "clickIdToAppleAppAccountToken does not round-trip $click_id"
  else
    echo "PASS DB: android click id is 36 chars ($click_id)"
  fi

  # --- 7. install-referrer.yaml (Android only) -----------------------------------
  if [ "$PLATFORM" = "android" ]; then
    click_json="$(curl -fsS -X POST "$APP_URL/api/track/click" -H 'content-type: application/json' -d '{"code":"alice"}')"
    referrer_click="$(printf %s "$click_json" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>process.stdout.write(JSON.parse(d).clickId || ''))")"
    [[ "$referrer_click" =~ ^clk_[0-9a-f]{32}$ ]] || fail "could not create a click for the referrer: $click_json"
    run_flow install-referrer --env "REFERRER=betterrewards_referral=$referrer_click&via=alice&br_days=30"
    count="$(db "select count(*) from mobile_attribution_tokens t where t.platform = 'android' and t.click_id = '$referrer_click'")"
    assert_count_ge "DB: (android, new user) bound to the referrer click" "$count" 1
  fi

  # --- 8. sign-out.yaml ----------------------------------------------------------
  run_flow sign-out
  echo "PASS sign-out cleared the local attribution (UI assertions in sign-out.yaml)"
}

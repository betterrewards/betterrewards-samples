# Flows of the samples that sell through a store directly (sourced, not run): run-ios.sh app-store
# and run-android.sh google-play. They stop before buying, which needs a store account: they check
# what a purchase would carry and that the instance knows it. The purchase itself is tested by hand
# (see README.md).

# What the iOS connect step waits for on this app's first screen.
CONNECT_ID="without-account-link"

prepare() {
  # Nothing here is delivered from the internet.
  export BR_TUNNEL_URL=none
}

after_instance_start() { :; }

run_flows() {
  run_flow without-account
  assert_count_ge "DB: alice's code recorded a click" \
    "$(db "select count(*) from clicks where code = 'alice' and source = 'code'")" 1
  assert_count_ge "DB: without an account, no user is bound" \
    "$(db "select (count(*) = 0)::int from mobile_attribution_tokens")" 1
  run_flow with-account
  assert_count_ge "DB: the signed-in user is bound to bob's code" \
    "$(db "select count(*) from mobile_attribution_tokens t join clicks c on c.id = t.click_id
      where t.platform = '$PLATFORM' and c.code = 'bob'")" 1
}

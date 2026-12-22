# BetterRewards with Google Play

A small Expo app for Android that sells one subscription directly through Google Play
Billing and credits the partner who sent the buyer.

## How to use

Copy this folder into a new project and run it against your own BetterRewards instance:

```sh
npx degit betterrewards/betterrewards-samples/expo-google-play my-app
```

No instance yet? Clone the main repository and this one next to each other; `npm run instance`
then starts a local one:

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/expo-google-play
```

[Run this sample](#run-this-sample) has the rest of the steps for both.

## Do your users sign in?

| | [Without an account](#without-an-account) | [With an account](#with-an-account) |
| --- | --- | --- |
| Use it when | People can buy without signing in | People sign in before they buy |
| Code you add | `applyCode(code)` and the id from the SDK | `identify(userId)`, `applyCode(code, { userId })` and the same id on the purchase |
| How the purchase finds the partner | The purchase carries `obfuscatedAccountId`: the referral stored on this phone, as it is | The purchase carries your user id as `obfuscatedAccountId`, bound to the code |
| Code entered on one phone, bought on another | Not credited | Credited |
| Users and sign-ups in Analytics | Not counted | Counted |
| In this sample | `app/without-account.tsx` | `app/with-account.tsx` |

Both ways credit the first payment and every renewal.

## Set up

Install the dependencies, then copy the settings file and fill it in:

```sh
npm install
cp .env.example .env.local
```

Create the app and the subscription in Play Console:

1. Create an app.
2. Build the sample with your package name and upload it to the internal testing track. Play Console
   offers subscriptions only after it has seen a build with Google Play Billing. You need this
   once; later builds can go straight to your phone or emulator.
   It has to be a release bundle (`.aab`) signed with your own upload key: the project Expo
   generates signs releases with the debug key, which Play Console refuses.
3. Under **Monetize → Subscriptions**, create a subscription and in it an auto-renewing base plan,
   for example monthly at $9.99, and activate it.
4. On the internal testing track, open **Testers**, tick an email list with the Google account you
   will buy with, and save. Open the track's **Join on the web** link with that account and accept.
   Tick the same list under **License testing**, so the account pays with a test card.
5. Create a [service account](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/connect-google-play.md) and give it access to the app. The
   instance verifies purchases with it.

`.env.local` takes that package name as `GOOGLE_PLAY_PACKAGE_NAME` (it also sets the
package name of the native build), and the product and base plan ids as
`EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_ID` and `EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_ID`.
`GOOGLE_PLAY_SERVICE_ACCOUNT_FILE` is only there so that `npm run instance` can
connect Google Play for you in sandbox mode; never prefix it with `EXPO_PUBLIC_`.

Add the config plugins to your Expo config ([`app.config.ts`](app.config.ts)).
`expo-iap` needs no options for Google Play. The BetterRewards plugin tells the SDK
where your instance is and sets up the native side of partner links, including the
Play Install Referrer. `http://10.0.2.2:3520` is the local instance from
`npm run instance`, at the address the Android emulator uses for your computer:

```ts
plugins: [
  "expo-router",
  "expo-secure-store",
  "expo-iap",
  [
    "@betterrewards/expo",
    {
      instanceUrl: process.env.BR_INSTANCE_URL ?? "http://10.0.2.2:3520",
      // Only if your instance has a short-link domain: its TRACKING_DOMAIN.
      trackingDomain: process.env.BR_TRACKING_DOMAIN,
      androidInstallReferrer: true,
    },
  ],
],
```

Changing `BR_INSTANCE_URL` changes the native build, so prebuild again after
changing it (`npx expo run:android` does that for you).

Wrap the app in the provider, with the store provider at the root
([`app/_layout.tsx`](app/_layout.tsx)):

```tsx
<BetterRewardsProvider linking={linking}>
  <StoreProvider>
    <Stack />
  </StoreProvider>
</BetterRewardsProvider>
```

`StoreProvider` ([`lib/google-play.tsx`](lib/google-play.tsx)) is the whole Google
Play side of the integration besides buying: it keeps the store connection and the
purchase listener alive at the root, and reports and acknowledges every purchase.
Purchases only earn once the instance can verify them with the Play Developer API:
`npm run instance` (below) connects a local one for you from
`GOOGLE_PLAY_SERVICE_ACCOUNT_FILE` in `.env.local`. For your own instance, connect
it once: the admin page **Integrations → Google Play** takes the service account's
JSON key and your package name.

## Without an account

Use this when people can buy without signing in. There is no user id to bind a
code to, so the purchase itself carries the referral, as its
`obfuscatedAccountId` ([`app/without-account.tsx`](app/without-account.tsx)):

```tsx
const { applyCode, client } = useBetterRewards();

// On the paywall, before buying:
const applied = await applyCode(code.trim());
// Right before buying: the referral stored on this phone, as it is.
const token = await client.getGooglePlayObfuscatedAccountId();
await buy(token);
```

What happens to the referral: `applyCode` records the code with the instance
and stores the referral on the phone. `getGooglePlayObfuscatedAccountId()`
returns that stored referral (the click id, 36 characters), and buying passes
it as Play's `obfuscatedAccountId`. When the purchase is reported (or Play
tells the instance about it, below), the instance verifies it with Google,
reads the account id back to the referral, and credits the partner for the
first payment and every renewal. Nobody is identified, so Analytics counts no
user or sign-up for this purchase. Without a referral the id is `null`, and
the purchase simply carries no account id.

Watch out for:

- **The code must be entered on the phone that buys, before buying.** The id
  comes from the referral stored on that phone; a code entered on another
  phone is not stored here, and a binding made after a purchase never claims
  that purchase or its renewals.

## With an account

Use this when people sign in before they buy. The same user id goes to
BetterRewards and, as `obfuscatedAccountId`, to Google Play, so the referral
belongs to the account rather than to one phone
([`app/with-account.tsx`](app/with-account.tsx)):

```tsx
const { applyCode, identify } = useBetterRewards();

// After sign-in (sign-up only right after the user signed up):
await identify(userId, { signup: true });

// On launch with a restored session, the same without the sign-up:
await identify(userId);

// On the paywall, before buying:
const applied = await applyCode(code.trim(), { userId });
await buy(userId);
```

Sign-out, in your app's sign-out handler ([`app/with-account.tsx`](app/with-account.tsx)):

```tsx
await clearAttribution();
```

What happens to the referral: `identify` binds the referral already on the
phone to the user id, and `applyCode(code, { userId })` binds the entered code
to it in the same request. The purchase carries that user id as its
`obfuscatedAccountId`, and the instance credits the partner the id is bound
to, even if the code was entered on another phone. That covers the first
payment and every renewal. The user also counts in Analytics, and as a sign-up
when `identify` carries `{ signup: true }` while a referral is stored.

Watch out for:

- **Pass exactly the same id** to `identify` / `applyCode` and to the purchase.
  They are compared ignoring case and across platforms, so use one id per user
  everywhere. Google Play accepts any id up to 64 characters as
  `obfuscatedAccountId`; this sample uses a UUID.
- **Use ids nobody can guess** (random UUIDs, not sequential numbers): anyone
  who knows an id can change its binding, which decides who is credited for
  that user's next purchase.
- **Call `identify` on launch with a restored session**, not only at sign-in,
  so the referral on the phone is bound again.
- **Call `clearAttribution()` on sign-out** (as above), so the next person on
  this phone does not inherit the referral or the user id.

## Report the purchase

Buying only opens the store's purchase sheet. The purchase itself arrives in `StoreProvider`
([`lib/google-play.tsx`](lib/google-play.tsx)), which does two things, in this order:

```ts
// Tells the instance, which checks the purchase with Google.
const report = await reportConversion({ purchaseToken, productId });
// Also when `report.ok` is false: the buyer has paid, and
// Google refunds a purchase that is not acknowledged within three days.
await finishTransaction({ purchase, isConsumable: false });
```

The instance looks the purchase up at Google and books the commission; it never trusts an amount
from the app. After that it checks renewals and refunds itself, every 12 hours.

**The report is how the instance learns about the purchase.** Google has no list of purchases to
read, so one whose report got lost is never seen, unless you also set up
[Real-time developer notifications](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/connect-google-play.md): do that before you go live.

## Partner discounts

Optional: a program can give referred customers a discount. On Google Play that is an offer on the
base plan ([how to set it up](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/products-and-store-offers.md)). `getPurchaseAttribution` returns
its id, and the sample buys with that offer's token. Google Play always needs a token, so without a
discount it is the base plan's own ([`lib/google-play.tsx`](lib/google-play.tsx)):

```ts
const attribution = await getPurchaseAttribution({
  productId: PRODUCT_ID,
  basePlanId: BASE_PLAN_ID,
});
const offers = ((await loadProduct()).subscriptionOffers ?? []).filter(
  (offer) => offer.basePlanIdAndroid === BASE_PLAN_ID,
);
// With a partner discount, the offer that carries it. Otherwise the base plan itself, which
// expo-iap lists as an offer with the base plan's id.
const offer =
  offers.find(({ id }) => id === attribution?.offerId) ??
  offers.find(({ id }) => id === BASE_PLAN_ID);
```

## Run this sample

You need Node, Android Studio, the app and subscription from [Set up](#set-up), a phone or an
emulator **with the Play Store**, signed in with the tester's Google account, and Docker for the
local instance. The local instance runs from the main repository next to this one; set
`BR_MAIN_REPO` if yours is elsewhere.

**With your own instance:** set `BR_INSTANCE_URL` to it, skip `npm run instance`, and use its
partner codes instead of `alice` and `bob`.

Start the local instance and leave it running; it opens a Cloudflare tunnel, so
**the instance is publicly reachable on the internet while it runs**, and with
`GOOGLE_PLAY_SERVICE_ACCOUNT_FILE` in `.env.local` it also connects Google
Play in sandbox mode for you:

```sh
npm run instance
npx expo run:android
```

License testers can buy in a debug build like this one, as long as its package name is the app's. On
a phone, set `BR_INSTANCE_URL` to the public address `npm run instance` printed.

Then, on the home screen ("Do your users sign in?"), pick a way:

- **Without an account:** enter the code `alice`, tap Apply, tap Buy, and
  confirm with the test card Google shows: nothing is charged. The 20% commission shows under **Commissions**
  in the instance's admin. Open it at the address `npm run instance` printed
  and sign in as `owner@example.test`; the sign-in link arrives in the local
  inbox at <http://localhost:3522>.
- **With an account:** tap Sign in, enter the code `bob`, tap Apply, tap Buy,
  and confirm the purchase the same way.

If the product row shows `missing`, the store returned no product for the id in `.env.local`: check
the package name, the subscription and its active base plan in [Set up](#set-up), and that the
device's Play account is a license tester. A new subscription can take a while to appear.

If the price shows but Google says "The item you were attempting to purchase could not be found",
the account has not accepted the internal test's invitation: see [Set up](#set-up).

Google sells a subscription once per Google account. To try the other way too, cancel the first one
in the Play Store and wait a few minutes: a test subscription's month lasts five.

## Go live

- Point `BR_INSTANCE_URL` at your real instance (HTTPS), set `trackingDomain`
  if it has a short-link domain, connect Google Play to it as in
  [Set up](#set-up), and prebuild again.
- Set up Real-time developer notifications (Pub/Sub) on the instance, as in
  [Report the purchase](#report-the-purchase), so renewals are seen even when
  a report never arrives.
- Promote the app from the testing track to production in Play Console.

## Clean up

```sh
npm run instance:stop
```

This stops the local instance and deletes its local data. Deactivate the
subscription in Play Console if you created one only for this sample.

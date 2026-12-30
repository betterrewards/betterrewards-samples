# BetterRewards with RevenueCat

Sell through RevenueCat and pay a commission to the partner who sent the buyer. Works for subscriptions
and for one-time purchases; this small Expo app for iOS and Android sells both. It buys from
RevenueCat's Test Store, so you need no App Store or Google Play account and nothing is charged.

## What you need to do

1. [**Set up**](#set-up): pass RevenueCat to the BetterRewards provider, and connect RevenueCat to your
   BetterRewards instance.
2. **Apply the partner's code** before the purchase. One call without accounts, three with; it depends on
   whether [your users sign in](#do-your-users-sign-in).

RevenueCat reports every purchase to the instance itself, so there is nothing else to send.

```
code "alice"     →   this app              →   RevenueCat               →   BetterRewards
or her link          keeps the referral        sends it with the sale       credits Alice
```

## What do you sell?

The steps are the same for both. This is all that differs ([`lib/revenuecat.ts`](lib/revenuecat.ts)):

| | Subscription | One-time purchase |
| --- | --- | --- |
| In RevenueCat | A subscription | A non-consumable, or a consumable such as credits |
| Load it with | `getProducts([id], PRODUCT_CATEGORY.SUBSCRIPTION)` | `getProducts([id], PRODUCT_CATEGORY.NON_SUBSCRIPTION)` |
| The partner earns on | The first payment and renewals | That one payment |

```ts
const [product] = await Purchases.getProducts([id], category);
await Purchases.purchaseStoreProduct(product);
```

If you buy from RevenueCat's offerings (`purchasePackage`), nothing differs at all.

## Do your users sign in?

| | [Without an account](#without-an-account) | [With an account](#with-an-account) |
| --- | --- | --- |
| Use it when | People can buy without signing in | People sign in before they buy |
| Code you add | `applyCode(code)` | `identify(userId)`, `applyCode(code, { userId })` and `Purchases.logIn(userId)` |
| How the purchase finds the partner | The referral is stored on RevenueCat's anonymous customer | The referral belongs to your user id |
| Code entered on one phone, bought on another | Not credited | Credited |
| Users and sign-ups in Analytics | Not counted | Counted |
| In this sample | `app/without-account.tsx` | `app/with-account.tsx` |

Both credit subscriptions, with every renewal, and one-time purchases.

## Set up

In RevenueCat's Test Store, create two products: a subscription `monthly`, for example at $9.99, and a
non-consumable `lifetime`, for example at $49.99. Sell only one of the two? Skip the other.

`.env.local` takes your Test Store public key as `EXPO_PUBLIC_REVENUECAT_API_KEY`
(RevenueCat → API keys → the Test Store's public key, `test_…`), and the product ids as
`EXPO_PUBLIC_REVENUECAT_PRODUCT_ID` (default `monthly`) and
`EXPO_PUBLIC_REVENUECAT_ONE_TIME_PRODUCT_ID` (default `lifetime`). `REVENUECAT_V2_SECRET_KEY`
and `REVENUECAT_PROJECT_ID` are only there so that `npm run instance` can connect
RevenueCat for you. Without a public key the app opens on a screen saying so
instead of crashing.

Add the config plugin to your Expo config ([`app.config.ts`](app.config.ts)).
It tells the SDK where your instance is and sets up the native side of partner
links. `http://localhost:3520` is the local instance from `npm run instance`:

```ts
plugins: [
  "expo-router",
  "expo-secure-store",
  [
    "@betterrewards/expo",
    {
      instanceUrl: process.env.BR_INSTANCE_URL ?? "http://localhost:3520",
      // Only if your instance has a short-link domain: its TRACKING_DOMAIN.
      trackingDomain: process.env.BR_TRACKING_DOMAIN,
      androidInstallReferrer: true,
    },
  ],
],
```

Changing `BR_INSTANCE_URL` changes the native build, so prebuild again after
changing it (`npx expo run:ios` / `run:android` do that for you). On the Android
emulator the host is `10.0.2.2`, so there set `BR_INSTANCE_URL=http://10.0.2.2:3520`.

Configure RevenueCat before the provider mounts, and pass it to the provider
([`lib/revenuecat.ts`](lib/revenuecat.ts), [`app/_layout.tsx`](app/_layout.tsx)):

```ts
// lib/revenuecat.ts — loads with the root layout, before the provider mounts
Purchases.configure({ apiKey });
```

```tsx
// app/_layout.tsx
<BetterRewardsProvider linking={linking} revenueCat={Purchases}>
  <Stack />
</BetterRewardsProvider>
```

`revenueCat={Purchases}` is the whole RevenueCat side of the integration: the
provider keeps the customer's `betterrewards_referral` attribute in step with
the referral stored on the phone, and RevenueCat sends that attribute with every
purchase event. Purchases only earn once RevenueCat can reach your instance.
`npm run instance` (below) connects a local one for you from the two
`REVENUECAT_…` keys in `.env.local`. For your own instance, connect it once: the
admin page **Integrations → RevenueCat** shows a webhook URL and an
`Authorization` header value; copy both into a new webhook in RevenueCat under
**Integrations → Webhooks**.

## Without an account

Use this when people can buy without signing in. There is no user id to bind a
code to, so the referral rides on RevenueCat's anonymous customer instead
([`app/without-account.tsx`](app/without-account.tsx)):

```tsx
const { applyCode, applyCopiedLink, referral } = useBetterRewards();

// On the paywall, before buying:
// iPhone: the partner's link copied on the way to the App Store, if any (needs trackingDomain).
await applyCopiedLink();
// Or the code (or link) the user enters:
const result = await applyCode(code);
// referral?.partner.name is who was found.
```

What happens to the referral: `applyCode` records the code with the instance
and stores the referral on the phone. The provider then sets
`betterrewards_referral` on RevenueCat's anonymous customer
(`$RCAnonymousID`), and sends it again whenever the referral changes. When the
purchase is made, RevenueCat's webhook reports it to the instance with that
attribute, and the instance credits the partner for the first payment and every
renewal. Nobody is identified, so Analytics counts no user or sign-up for
this purchase.

Watch out for:

- **The code must be entered on the phone that buys, before buying.** The
  attribute sits on that phone's anonymous customer; a code entered on another
  phone is not on this customer, and a binding made after a purchase never
  claims that purchase or its renewals.
- **Reinstalling makes a new anonymous customer.** The attribute does not carry
  over, so enter the code again after a reinstall, before buying.

## With an account

Use this when people sign in before they buy. The same user id goes to
BetterRewards and to RevenueCat, so the referral belongs to the account rather
than to one phone ([`app/with-account.tsx`](app/with-account.tsx)):

```tsx
const { applyCode, applyCopiedLink, identify } = useBetterRewards();

// After sign-in (sign-up only right after the user signed up):
await Purchases.logIn(userId);
await identify(userId, { signup: true });

// On launch with a restored session, the same without the sign-up:
await Purchases.logIn(userId);
await identify(userId);

// On the paywall, before buying:
await applyCopiedLink({ userId }); // iPhone, as above
const result = await applyCode(code, { userId });
```

Sign-out, in your app's sign-out handler ([`app/with-account.tsx`](app/with-account.tsx)):

```tsx
await clearAttribution();
await Purchases.logOut();
```

What happens to the referral: `identify` binds the referral already on the
phone to the user id, and `applyCode(code, { userId })` binds the entered code
to it in the same request. RevenueCat reports every purchase with that user id,
because of `logIn`, and the instance credits the partner the id is bound to, even
if the code was entered on another phone. That covers the first payment and every
renewal. The user also counts in Analytics, and as a sign-up when `identify`
carries `{ signup: true }` while a referral is stored.

Watch out for:

- **Pass exactly the same id** to `identify` / `applyCode` and to
  `Purchases.logIn`. They are compared ignoring case and across platforms, so
  use one id per user everywhere.
- **Use ids nobody can guess** (random UUIDs, not sequential numbers): anyone
  who knows an id can change its binding, which decides who is credited for
  that user's next purchase.
- **Call `identify` on launch with a restored session**, not only at sign-in,
  so the referral on the phone is bound again.
- **Call `clearAttribution()` on sign-out** (as above, before `Purchases.logOut()`),
  so the next person on this phone does not inherit the referral or the user id.

## Run this sample

You need Node, Xcode or Android Studio (for a simulator or emulator), a RevenueCat project with the
two Test Store products from [Set up](#set-up), and Docker for the local instance. The
local instance runs from the main repository next to this one; set `BR_MAIN_REPO` if yours is
elsewhere.

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/expo-revenuecat
npm install
cp .env.example .env.local
```

Fill in `.env.local` as in [Set up](#set-up).

**Already have an instance?** Copy only this folder, set `BR_INSTANCE_URL` to your instance, skip
`npm run instance`, and use your partners' codes instead of `alice` and `bob`:

```sh
npx degit betterrewards/betterrewards-samples/expo-revenuecat my-app
```

Start the local instance and leave it running; it opens a Cloudflare tunnel, so
**the instance is publicly reachable on the internet while it runs**, and with
the two `REVENUECAT_…` keys in `.env.local` it also creates the sandbox webhook
above for you:

```sh
npm run instance
npx expo run:ios
```

On the Android emulator, point the build at the host instead:

```sh
BR_INSTANCE_URL=http://10.0.2.2:3520 npx expo run:android
```

Then, on the home screen ("Do your users sign in?"), pick a way:

- **Without an account:** enter the code `alice`, tap Apply, tap **Subscribe** or **Buy once**,
  and in RevenueCat's Test Store dialog choose "Test valid purchase". The 20%
  commission shows under **Commissions** in the instance's admin. Open it at the
  address `npm run instance` printed and sign in as `owner@example.test`; the
  sign-in link arrives in the local inbox at <http://localhost:3522>.
- **With an account:** tap Sign in, enter the code `bob`, tap Apply, tap
  one of the two buttons, and choose "Test valid purchase" the same way.

A Test Store key works in development builds only; Test Store renewals repeat
every few minutes for a while and then let the subscription expire.

## Go live

- Swap the Test Store key for RevenueCat's own keys (RevenueCat → API keys).
  iOS and Android have different ones, so choose by `Platform.OS` in
  [`lib/revenuecat.ts`](lib/revenuecat.ts), and rebuild. Only public keys go in
  the app; the v2 secret key stays out of it.
- Point `BR_INSTANCE_URL` at your real instance (HTTPS), set `trackingDomain`
  if it has a short-link domain, connect RevenueCat to it as in
  [Set up](#set-up), and prebuild again.
- `react-native-purchases` stays on version 11 (pinned `11.1.1` in
  [`package.json`](package.json)): from version 12 its iOS side needs Swift
  Package Manager, and RevenueCat recommends 11 for Expo apps whose other
  native modules still use CocoaPods.

## Clean up

```sh
npm run instance:stop
```

This stops the local instance, deletes its local data, and removes the webhook
it created in RevenueCat. Archive the Test Store products in RevenueCat if you
created them only for this sample.

# BetterRewards with the App Store

A small Expo app for iOS that sells one subscription directly through the App Store
(StoreKit 2) and credits the partner who sent the buyer.

## How to use

Copy this folder into a new project and run it against your own BetterRewards instance:

```sh
npx degit betterrewards/betterrewards-samples/expo-app-store my-app
```

No instance yet? Clone the main repository and this one next to each other; `npm run instance`
then starts a local one:

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/expo-app-store
```

[Run this sample](#run-this-sample) has the rest of the steps for both.

## Do your users sign in?

| | [Without an account](#without-an-account) | [With an account](#with-an-account) |
| --- | --- | --- |
| Use it when | People can buy without signing in | People sign in before they buy |
| Code you add | `applyCode(code)` and the token from the SDK | `identify(userId)`, `applyCode(code, { userId })` and the same id on the purchase |
| How the purchase finds the partner | The purchase carries `appAccountToken`: the referral stored on this phone, converted to a UUID | The purchase carries your user id as `appAccountToken`, bound to the code |
| Code entered on one phone, bought on another | Not credited | Credited |
| Users and sign-ups in Analytics | Not counted | Counted |
| In this sample | `app/without-account.tsx` | `app/with-account.tsx` |

Both ways credit the first payment. For renewals, give the app a
[notification URL](#report-the-purchase).

## Set up

Install the dependencies, then copy the settings file and fill it in:

```sh
npm install
cp .env.example .env.local
```

Create the app and the subscription in App Store Connect:

1. Create an app for iOS with your bundle id. Your account needs an active Paid Apps agreement;
   without it the store returns no products.
2. Under **Subscriptions**, create a group and in it an auto-renewable subscription, for example
   monthly at $9.99. Give it a price, a localization and availability in your Sandbox Apple
   Account's country. For this sample it does not have to be submitted, and its status can stay
   **Missing Metadata**.
3. Create a [Team key](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/connect-app-store.md) with the App Manager role. The instance verifies
   purchases with it.

`.env.local` takes that bundle id as `APP_STORE_BUNDLE_ID` (it also sets the bundle id
of the native build) and the product id as `EXPO_PUBLIC_APP_STORE_PRODUCT_ID`.
`APP_STORE_ISSUER_ID` and `APP_STORE_PRIVATE_KEY_FILE` are only there so that
`npm run instance` can connect the App Store for you in sandbox mode; never prefix
them with `EXPO_PUBLIC_`, and keep the `.p8` file's name (`AuthKey_<KEY ID>.p8`).

Add the config plugins to your Expo config ([`app.config.ts`](app.config.ts)).
`expo-iap` needs no options for the App Store. The BetterRewards plugin tells the SDK
where your instance is and sets up the native side of partner links.
`http://localhost:3520` is the local instance from `npm run instance`:

```ts
plugins: [
  "expo-router",
  "expo-secure-store",
  "expo-iap",
  [
    "@betterrewards/expo",
    {
      instanceUrl: process.env.BR_INSTANCE_URL ?? "http://localhost:3520",
      // Only if your instance has a short-link domain: its TRACKING_DOMAIN.
      trackingDomain: process.env.BR_TRACKING_DOMAIN,
    },
  ],
],
```

Changing `BR_INSTANCE_URL` changes the native build, so prebuild again after
changing it (`npx expo run:ios` does that for you).

Wrap the app in the provider, with the store provider at the root
([`app/_layout.tsx`](app/_layout.tsx)):

```tsx
<BetterRewardsProvider linking={linking}>
  <StoreProvider>
    <Stack />
  </StoreProvider>
</BetterRewardsProvider>
```

`StoreProvider` ([`lib/app-store.tsx`](lib/app-store.tsx)) is the whole App Store side
of the integration besides buying: it keeps the store connection and the purchase
listener alive at the root, and reports and finishes every purchase. Purchases only
earn once the instance can verify them with Apple: `npm run instance` (below) connects
a local one for you from the two `APP_STORE_…` settings in `.env.local`. For your own
instance, connect it once: the admin page **Integrations → App Store** takes the same
Team key (`.p8` file and Issuer ID) and your bundle id.

## Without an account

Use this when people can buy without signing in. There is no user id to bind a
code to, so the purchase itself carries the referral, as its `appAccountToken`
([`app/without-account.tsx`](app/without-account.tsx)):

```tsx
const { applyCode, client } = useBetterRewards();

// On the paywall, before buying:
const applied = await applyCode(code.trim());
// Right before buying: the referral stored on this phone, as a UUID.
const token = await client.getAppleAppAccountToken();
await buy(token);
```

What happens to the referral: `applyCode` records the code with the instance
and stores the referral on the phone. `getAppleAppAccountToken()` converts that
stored referral to a UUID (on the phone, with no network call), and buying passes
it as StoreKit's `appAccountToken`. When the purchase is reported (or Apple tells
the instance about it, below), the instance verifies the signed transaction,
reads the token back to the referral, and credits the partner for the first
payment and every renewal. Nobody is identified, so Analytics counts no user or
sign-up for this purchase. Without a referral the token is `null`, and the
purchase simply carries no token.

Watch out for:

- **The code must be entered on the phone that buys, before buying.** The
  token comes from the referral stored on that phone; a code entered on another
  phone is not stored here, and a binding made after a purchase never claims
  that purchase or its renewals.

## With an account

Use this when people sign in before they buy. The same user id goes to
BetterRewards and, as `appAccountToken`, to the App Store, so the referral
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
`appAccountToken`, and the instance credits the partner the id is bound to,
even if the code was entered on another phone. That covers the first payment
and every renewal. The user also counts in Analytics, and as a sign-up when
`identify` carries `{ signup: true }` while a referral is stored.

Watch out for:

- **Pass exactly the same id** to `identify` / `applyCode` and to the purchase.
  They are compared ignoring case and across platforms, so use one id per user
  everywhere. On the App Store the id must be a UUID, because StoreKit only
  accepts a UUID as `appAccountToken`.
- **Use ids nobody can guess** (random UUIDs, not sequential numbers): anyone
  who knows an id can change its binding, which decides who is credited for
  that user's next purchase.
- **Call `identify` on launch with a restored session**, not only at sign-in,
  so the referral on the phone is bound again.
- **Call `clearAttribution()` on sign-out** (as above), so the next person on
  this phone does not inherit the referral or the user id.

## Report the purchase

Buying only opens the store's purchase sheet. The purchase itself arrives in `StoreProvider`
([`lib/app-store.tsx`](lib/app-store.tsx)), which does two things, in this order:

```ts
// Tells the instance, which checks the purchase with Apple.
const report = await reportConversion({ transactionId });
// Also when `report.ok` is false: the buyer has paid.
await finishTransaction({ purchase, isConsumable: false });
```

The instance looks the transaction up at Apple and books the commission; it never trusts an amount
from the app. Until a purchase is finished, the App Store delivers it again at every launch, and
the sample then does the same two steps.

The App Store also delivers a renewal to the app the next time it runs, and the sample reports it
the same way. Do not rely on that: people may not open the app, and refunds never arrive there.
**Every renewal and refund, and purchases whose report got lost, come from Apple's notification
history**, which the instance reads every 12 hours. Apple keeps that history only for an app with a **Version 2** App Store Server Notifications
URL (App Store Connect → your app → App Information). Use the one your backend already has, or
`https://<your instance>/api/webhooks/billing/app_store`, which also delivers them in real time.

## Partner discounts

Optional: a program can give referred customers a discount. On the App Store that is a second
subscription, the referral product, with an introductory offer
([how to set it up](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/products-and-store-offers.md)). `getPurchaseAttribution` returns its
product id, and the sample shows and sells it instead of the normal one
([`lib/app-store.tsx`](lib/app-store.tsx)):

```ts
const attribution = await getPurchaseAttribution({ productId: PRODUCT_ID });
return attribution?.offerId ?? PRODUCT_ID;
```

## Run this sample

You need Node, Xcode, an iPhone, the app and subscription from [Set up](#set-up), a Sandbox Apple Account from
the same developer account (App Store Connect → **Users and Access → Sandbox**), and Docker for the
local instance. The local instance runs from the main repository next to this one; set
`BR_MAIN_REPO` if yours is elsewhere.

**With your own instance:** set `BR_INSTANCE_URL` to it, skip `npm run instance`, and use its
partner codes instead of `alice` and `bob`.

Start the local instance and leave it running; it opens a Cloudflare tunnel, so
**the instance is publicly reachable on the internet while it runs**, and with
the two `APP_STORE_…` settings in `.env.local` it also connects the App Store
in sandbox mode for you:

```sh
npm run instance
```

Buying needs a real iPhone. The simulator shows the price, but Apple refuses the Sandbox account
there and the app says `cancelled`. The phone cannot reach `localhost`, so set `BR_INSTANCE_URL`
in `.env.local` to the public address `npm run instance` printed. Then connect the iPhone, turn on
Developer Mode on it, and run:

```sh
npx expo run:ios --device
```

Xcode signs the app with the team that owns the bundle id. The tunnel's address changes each time
the instance starts; set it and run the command again.

Then, on the home screen ("Do your users sign in?"), pick a way:

- **Without an account:** enter the code `alice`, tap Apply, tap Buy, and
  confirm the purchase with your Sandbox Apple Account: nothing is charged. The 20% commission shows under **Commissions**
  in the instance's admin. Open it at the address `npm run instance` printed
  and sign in as `owner@example.test`; the sign-in link arrives in the local
  inbox at <http://localhost:3522>.
- **With an account:** tap Sign in, enter the code `bob`, tap Apply, tap Buy,
  and confirm the purchase the same way.

If the product row shows `missing`, the store returned no product for the id
in `.env.local`: check the bundle id, the product id, the agreement and the subscription's status in
[Set up](#set-up). A new subscription can take a while to appear.

Apple sells a subscription once per Sandbox account; buying it again says `cancelled`. To try the
other way too, clear the account's purchase history (App Store Connect → **Users and Access →
Sandbox**), wait a few minutes and reopen the app. Or sign in with another Sandbox account on the
iPhone, under **Settings → Developer → Sandbox Apple Account**.

## Go live

- Point `BR_INSTANCE_URL` at your real instance (HTTPS), set `trackingDomain`
  if it has a short-link domain, connect the App Store to it as in
  [Set up](#set-up), and prebuild again.
- Set a **Version 2** App Store Server Notifications URL for production (and
  sandbox, while testing against your instance), as in
  [Report the purchase](#report-the-purchase).
- Submit the subscription for App Review with your app; a new subscription
  passes App Review once before it can be sold.

## Clean up

```sh
npm run instance:stop
```

This stops the local instance and deletes its local data. Archive the
subscription in App Store Connect if you created one only for this sample.

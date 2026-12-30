# BetterRewards with the App Store

Sell directly through the App Store (StoreKit 2) and pay a commission to the partner who sent the
buyer. Works for subscriptions and for one-time purchases; this small Expo app for iOS sells both.

## What you need to do

1. [**Set up**](#set-up): create the products, add the BetterRewards provider to the app, and connect
   the App Store to your BetterRewards instance.
2. [**Take the partner's code**](#take-the-partners-code) on the paywall, and **put the referral on the
   purchase**. What goes there depends on whether [your users sign in](#do-your-users-sign-in).
3. [**Report the purchase**](#report-the-purchase): one call when it is paid. The instance checks it with
   Apple and credits the partner.

```
code "alice"     →   this app              →   App Store purchase    →   BetterRewards
or her link          keeps the referral        carries the referral      credits Alice
```

## What do you sell?

The steps are the same for both. This is all that differs
([`lib/app-store.tsx`](lib/app-store.tsx)):

| | Subscription | One-time purchase |
| --- | --- | --- |
| In App Store Connect | An auto-renewable subscription | A non-consumable in-app purchase |
| Load and buy it with | `type: "subs"` | `type: "in-app"` |
| Report it with | `reportPurchases([purchase])` | The same |
| The partner earns on | The first payment and renewals | That one payment |
| [Partner discount](#partner-discounts) | Yes | No |

- **Credits, coins and other things people buy again** are one-time purchases too: finish them with
  `isConsumable: true`.
- **In the program's product list, choose nothing for the App Store.** Then everything sold there earns. As
  soon as you choose subscriptions there, only those earn, and one-time products cannot be chosen.

## Do your users sign in?

| | [Without an account](#without-an-account) | [With an account](#with-an-account) |
| --- | --- | --- |
| Use it when | People can buy without signing in | People sign in before they buy |
| What you add | Nothing | Your user id, as the provider's `userId` |
| On the purchase, as `appAccountToken` | The stored referral as a UUID, from the SDK | Your user id |
| Code entered on one phone, bought on another | Not credited | Credited |
| Users and sign-ups in Analytics | Not counted | Counted |
| In this sample | `app/without-account.tsx` | `app/with-account.tsx` |

Both credit subscriptions and one-time purchases. For renewals, give the app a
[notification URL](#report-the-purchase).

## Set up

Create the app and its products in App Store Connect:

1. Create an app for iOS with your bundle id. Your account needs an active Paid Apps agreement;
   without it the store returns no products.
2. Under **Subscriptions**, create a group and in it an auto-renewable subscription, for example
   monthly at $9.99. Give it a price, a localization and availability in your Sandbox Apple
   Account's country. For this sample it does not have to be submitted, and its status can stay
   **Missing Metadata**.
3. Under **In-App Purchases**, create a non-consumable, for example a lifetime unlock at $49.99, with a
   price, a localization and availability as above. Sell only one of the two? Skip the other; the app
   shows it as missing.
4. Create a [Team key](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/connect-app-store.md) with the App Manager role. The instance verifies
   purchases with it.

`.env.local` takes that bundle id as `APP_STORE_BUNDLE_ID` (it also sets the bundle id
of the native build), the subscription's product id as `EXPO_PUBLIC_APP_STORE_PRODUCT_ID` and the
one-time product's as `EXPO_PUBLIC_APP_STORE_ONE_TIME_PRODUCT_ID`.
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
<BetterRewardsProvider linking={Linking} userId={user?.id} userCreatedAt={user?.createdAt}>
  <StoreProvider>
    <Stack />
  </StoreProvider>
</BetterRewardsProvider>
```

`userId` and `userCreatedAt` are for an app [with accounts](#with-an-account); leave both out
without. `Linking` is React Native's own.

`StoreProvider` ([`lib/app-store.tsx`](lib/app-store.tsx)) is the whole App Store side
of the integration besides buying: it keeps the store connection and the purchase
listener alive at the root, and reports and finishes every purchase. Purchases only
earn once the instance can verify them with Apple: `npm run instance` (below) connects
a local one for you from the two `APP_STORE_…` settings in `.env.local`. For your own
instance, connect it once: the admin page **Integrations → App Store** takes the same
Team key (`.p8` file and Issuer ID) and your bundle id.

## Take the partner's code

The same for both ways. Put it on the paywall, before the purchase
([`components/partner-code.tsx`](components/partner-code.tsx)):

```tsx
const { code, setCode, apply, applying, error, partner } = usePartnerCode();

if (partner) return <Text>Referred by {partner}</Text>;
return (
  <>
    <TextInput value={code} onChangeText={setCode} onSubmitEditing={() => void apply()} />
    <Button label="Apply" disabled={applying} onPress={() => void apply()} />
    {error && <Text>{ERRORS[error]}</Text>}
  </>
);
```

`usePartnerCode` holds the text, applies it, and says what went wrong (`"unknown_code"` or
`"try_again"`) or who the partner is, also when a partner's link already told. People can paste the
partner's link as well as type the code, so do not limit the field's length.

An iPhone app does not learn which link led to the App Store. When the visitor taps the App Store
button on the partner's page, that page copies the link, and `usePartnerCode` looks for it once per
install; iOS asks the user first. This needs `trackingDomain`. The sample also shows the system's
paste button, which pastes without asking.

## Without an account

Use this when people can buy without signing in. There is no user id to bind a code to, so the
purchase itself carries the referral, as its `appAccountToken`
([`app/without-account.tsx`](app/without-account.tsx)):

```tsx
const { client } = useBetterRewards();

// Right before buying: the referral stored on this phone, as a UUID for StoreKit.
const token = await client.getAppleAppAccountToken();
await buy("once", token); // or "subscription"
```

What happens to the referral: applying the code records it with the instance and stores the
referral on the phone. `getAppleAppAccountToken()` reads it from there, with no network
call. When the purchase is reported (or Apple tells the instance about it, below), the instance
verifies it with Apple, reads the token back to the referral, and credits the partner for the first
payment and every renewal. Nobody is identified, so Analytics counts no user or sign-up for this
purchase. Without a referral the token is `null`, and the purchase simply carries none.

Watch out for:

- **The code must be entered on the phone that buys, before buying.** The token comes from the
  referral stored on that phone; a code entered on another phone is not stored here, and a binding
  made after a purchase never claims that purchase or its renewals.

## With an account

Use this when people sign in before they buy. The same user id goes to the BetterRewards provider
and, as `appAccountToken`, to the App Store, so the referral belongs to the account rather than to one phone
([`app/_layout.tsx`](app/_layout.tsx), [`app/with-account.tsx`](app/with-account.tsx)):

```tsx
// app/_layout.tsx: `user` is your own session. Undefined while it loads, and after a sign-out.
<BetterRewardsProvider linking={Linking} userId={user?.id} userCreatedAt={user?.createdAt}>

// The paywall:
await buy("once", user.id); // or "subscription"
```

What happens to the referral: the SDK binds the user to the referral on the phone, whether it came
from a link or a code, before or after signing in. The purchase carries the user id, and the
instance credits the partner that id is bound to, even if the code was entered on another phone.
That covers the first payment and every renewal. The user also counts in Analytics, and as a
sign-up when `userCreatedAt` is less than an hour ago.

After a sign-out the referral waits for the same user to come back. When somebody else signs in on
the phone it is dropped, so it never counts for the wrong person. There is nothing to call.

Watch out for:

- **The id must be the same** in the provider and on the purchase. Ids are compared ignoring case and
  across platforms, so use one id per user everywhere. On the App
  Store the id must be a UUID, because StoreKit accepts nothing else as `appAccountToken`.
- **Use ids nobody can guess** (random UUIDs, not sequential numbers): anyone who knows an id can
  change its binding, which decides who is credited for that user's next purchase.
- **Pass ids of signed-in users only**, not a guest id that changes at sign-up.

## Report the purchase

Buying only opens the store's purchase sheet. The purchase itself arrives in `StoreProvider`
([`lib/app-store.tsx`](lib/app-store.tsx)), which does two things, in this order:

```ts
// Tells the instance, which checks the purchase with Apple. Nothing comes back for one it
// already accepted.
const [report] = await reportPurchases([purchase]);
// Also when the report failed: the buyer has paid, and the SDK sends a report without an
// answer again. `isConsumable` is true for something people buy again and again, such as
// credits.
await finishTransaction({ purchase, isConsumable: false });
```

The instance looks the transaction up at Apple and books the commission; it never trusts an amount
from the app. Until a purchase is finished, the App Store delivers it again at every launch, and
the sample then does the same two steps.

This is the same for a subscription and a one-time purchase, and for a one-time purchase it is all
there is to report.

The App Store also delivers a renewal to the app the next time it runs, and the sample reports it
the same way. Do not rely on that: people may not open the app, and refunds never arrive there.
**Every renewal and refund, and purchases whose report got lost, come from Apple's notification
history**, which the instance reads every 12 hours. Apple keeps that history only for an app with a **Version 2** App Store Server Notifications
URL (App Store Connect → your app → App Information). Use the one your backend already has, or
`https://<your instance>/api/webhooks/billing/app_store`, which also delivers them in real time.

## Partner discounts

Optional, for subscriptions: a program can give referred customers a discount. On the App Store that
is a second subscription in the same group: at the same price with an introductory offer, or simply
cheaper ([how to choose and set it up](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/products-and-store-offers.md)).
`offerFor` names the product to sell instead, and the sample loads both, shows the regular price
struck through, and sells the partner's ([`lib/app-store.tsx`](lib/app-store.tsx),
[`components/products.tsx`](components/products.tsx)):

```ts
const { offerFor, ready } = useBetterRewards();

const partnerId = offerFor({ productId: id })?.productId; // undefined: sell the regular one
const products = await fetchProducts({ skus: partnerId ? [id, partnerId] : [id], type });
```

- **Wait for `ready`** before showing prices, or the regular one shows first.
- **When the store does not return the partner's product** (not approved yet, not sold in that
  country), the sample sells the regular one.
- The App Store has no such offer for one-time purchases.

## Run this sample

You need Node, Xcode, an iPhone, the app and products from [Set up](#set-up), a Sandbox Apple Account from
the same developer account (App Store Connect → **Users and Access → Sandbox**), and Docker for the
local instance. The local instance runs from the main repository next to this one; set
`BR_MAIN_REPO` if yours is elsewhere.

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/expo-app-store
npm install
cp .env.example .env.local
```

Fill in `.env.local` as in [Set up](#set-up).

**Already have an instance?** Copy only this folder, set `BR_INSTANCE_URL` to your instance, skip
`npm run instance`, and use your partners' codes instead of `alice` and `bob`:

```sh
npx degit betterrewards/betterrewards-samples/expo-app-store my-app
```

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

- **Without an account:** enter the code `alice`, tap Apply, tap **Subscribe** or **Buy once**, and
  confirm the purchase with your Sandbox Apple Account: nothing is charged. The 20% commission shows under **Commissions**
  in the instance's admin. Open it at the address `npm run instance` printed
  and sign in as `owner@example.test`; the sign-in link arrives in the local
  inbox at <http://localhost:3522>.
- **With an account:** tap Sign in, enter the code `bob`, tap Apply, tap one
  of the two buttons, and confirm the purchase the same way.

If a price shows `missing`, the store returned no product for the id
in `.env.local`: check the bundle id, the product id, the agreement and the product's status in
[Set up](#set-up). A new product can take a while to appear.

Apple sells a subscription or a non-consumable once per Sandbox account; buying it again says
`cancelled`. To try the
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
- Submit the products for App Review with your app; a new product
  passes App Review once before it can be sold.

## Clean up

```sh
npm run instance:stop
```

This stops the local instance and deletes its local data. Remove the
products from sale in App Store Connect if you created them only for this sample.

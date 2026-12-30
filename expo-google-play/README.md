# BetterRewards with Google Play

Sell directly through Google Play (Play Billing) and pay a commission to the partner who sent the
buyer. Works for subscriptions and for one-time purchases; this small Expo app for Android sells both.

## What you need to do

1. [**Set up**](#set-up): create the products, add the BetterRewards provider to the app, and connect
   Google Play to your BetterRewards instance.
2. **Apply the partner's code** before the purchase, and **put the referral on the purchase**. Two short
   calls; which ones depends on whether [your users sign in](#do-your-users-sign-in).
3. [**Report the purchase**](#report-the-purchase): one call when it is paid. The instance checks it with
   Google and credits the partner.

```
code "alice"     →   this app              →   Google Play purchase  →   BetterRewards
or her link          keeps the referral        carries the referral      credits Alice
```

## What do you sell?

The steps are the same for both. This is all that differs
([`lib/google-play.tsx`](lib/google-play.tsx)):

| | Subscription | One-time purchase |
| --- | --- | --- |
| In Play Console | A subscription with a base plan | A one-time product |
| Buy it with | The base plan's offer token | No token |
| Load and buy it with | `type: "subs"` | `type: "in-app"` |
| Report it with | `purchaseKind: "subscription"` | `purchaseKind: "one_time"` |
| The partner earns on | The first payment and renewals | That one payment |
| [Partner discount](#partner-discounts) | Yes | No |

- **Do not forget `purchaseKind: "one_time"`.** Without it the instance looks for a subscription and
  finds none, so the report earns nothing.
- **Credits, coins and other things people buy again** are one-time purchases too: finish them with
  `isConsumable: true`.
- **In the program's product list, choose nothing for Google Play.** Then everything sold there earns. As
  soon as you choose subscriptions there, only those earn, and one-time products cannot be chosen.

## Do your users sign in?

| | [Without an account](#without-an-account) | [With an account](#with-an-account) |
| --- | --- | --- |
| Use it when | People can buy without signing in | People sign in before they buy |
| Before the purchase | `applyCode(code)` | `identify(userId)`, `applyCode(code, { userId })` |
| On the purchase, as `obfuscatedAccountId` | The stored referral, from the SDK | Your user id |
| Code entered on one phone, bought on another | Not credited | Credited |
| Users and sign-ups in Analytics | Not counted | Counted |
| In this sample | `app/without-account.tsx` | `app/with-account.tsx` |

Both credit subscriptions, with every renewal, and one-time purchases.

## Set up

Create the app and its products in Play Console:

1. Create an app.
2. Build the sample with your package name and upload it to the internal testing track. Play Console
   offers products only after it has seen a build with Google Play Billing. You need this
   once; later builds can go straight to your phone or emulator.
   It has to be a release bundle (`.aab`) signed with your own upload key: the project Expo
   generates signs releases with the debug key, which Play Console refuses.
3. Under **Monetize → Subscriptions**, create a subscription and in it an auto-renewing base plan,
   for example monthly at $9.99, and activate it.
4. Under **Monetize → One-time products**, create a product, for example a lifetime unlock. Add a
   purchase option of type **Buy** to it, for example at $49.99, and activate that option: the app
   cannot load the product without an active one. Sell only one of the two? Skip the other; the app
   shows it as missing.
5. On the internal testing track, open **Testers**, tick an email list with the Google account you
   will buy with, and save. Open the track's **Join on the web** link with that account and accept.
   Tick the same list under **License testing**, so the account pays with a test card.
6. Create a [service account](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/connect-google-play.md) and give it access to the app. The
   instance verifies purchases with it. After ticking its permissions press **Apply**, then
   **Save changes** at the bottom of the page: until both are done, Google answers
   `403 The caller does not have permission`.

`.env.local` takes that package name as `GOOGLE_PLAY_PACKAGE_NAME` (it also sets the
package name of the native build), the subscription and base plan ids as
`EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_ID` and `EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_ID`, and the one-time
product's id as `EXPO_PUBLIC_GOOGLE_PLAY_ONE_TIME_PRODUCT_ID`.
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
await buy("once", token); // or "subscription"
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
await buy("once", userId); // or "subscription"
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
const report = await reportConversion({
  purchaseToken,
  productId,
  // Google looks the two up in different places: without this, a one-time purchase is
  // not found and earns nothing.
  purchaseKind: productId === PRODUCTS.once.id ? "one_time" : "subscription",
});
// Also when `report.ok` is false: the buyer has paid, and the SDK sends a report that got no
// answer again at the next launch. Google refunds a purchase that is not acknowledged within
// three days. `isConsumable` is true for something people buy again and again, such as credits.
await finishTransaction({ purchase, isConsumable: false });
```

The instance looks the purchase up at Google and books the commission; it never trusts an amount
from the app. After that it checks renewals and refunds itself, every 12 hours.

**The report is how the instance learns about the purchase.** Google has no list of purchases to
read, so the app makes sure the report arrives:

- **No connection, or the instance does not answer.** The SDK (0.3.0 or later) keeps the report on
  the phone for up to 30 days and sends it again at the next launch.
- **The app is closed before it reports.** The purchase is not acknowledged yet, so
  `getAvailablePurchases()` returns it at the next launch and the sample does the same two steps.

Only a buyer whose report failed and who never opens the app again is missed. To catch them too, set
up
[Real-time developer notifications](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/connect-google-play.md).

## Partner discounts

Optional, for subscriptions: a program can give referred customers a discount. On Google Play that is
an offer on the base plan ([how to set it up](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/products-and-store-offers.md)). `getPurchaseAttribution` returns
its id, and the sample buys with that offer's token. A subscription always needs a token, so without a
discount it is the base plan's own ([`lib/google-play.tsx`](lib/google-play.tsx)):

```ts
const attribution = await getPurchaseAttribution({ productId: sku, basePlanId: BASE_PLAN_ID });
const offers = ((await loadProduct("subscription")).subscriptionOffers ?? []).filter(
  (offer) => offer.basePlanIdAndroid === BASE_PLAN_ID,
);
// With a partner discount, the offer that carries it. Otherwise the base plan itself, which
// expo-iap lists as an offer with the base plan's id.
const offer =
  offers.find(({ id }) => id === attribution?.offerId) ??
  offers.find(({ id }) => id === BASE_PLAN_ID);
```

## Run this sample

You need Node, Android Studio, the app and products from [Set up](#set-up), a phone or an
emulator **with the Play Store**, signed in with the tester's Google account, and Docker for the
local instance. The local instance runs from the main repository next to this one; set
`BR_MAIN_REPO` if yours is elsewhere.

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/expo-google-play
npm install
cp .env.example .env.local
```

Fill in `.env.local` as in [Set up](#set-up).

**Already have an instance?** Copy only this folder, set `BR_INSTANCE_URL` to your instance, skip
`npm run instance`, and use your partners' codes instead of `alice` and `bob`:

```sh
npx degit betterrewards/betterrewards-samples/expo-google-play my-app
```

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

- **Without an account:** enter the code `alice`, tap Apply, tap **Subscribe** or **Buy once**, and
  confirm with the test card Google shows: nothing is charged. The 20% commission shows under **Commissions**
  in the instance's admin. Open it at the address `npm run instance` printed
  and sign in as `owner@example.test`; the sign-in link arrives in the local
  inbox at <http://localhost:3522>.
- **With an account:** tap Sign in, enter the code `bob`, tap Apply, tap one
  of the two buttons, and confirm the purchase the same way.

If a price shows `missing`, the store returned no product for the id in `.env.local`: check
the package name, that the product (and a subscription's base plan) is active in [Set up](#set-up), and
that the device's Play account is a license tester. A new product can take a while to appear.

If the price shows but Google says "The item you were attempting to purchase could not be found",
the account has not accepted the internal test's invitation: see [Set up](#set-up).

Google sells a subscription, and a one-time product that is not consumed, once per Google account. To
try the other way too, cancel the subscription in the Play Store and wait a few minutes (a test
subscription's month lasts five), or refund the one-time order in Play Console and revoke it.

## Go live

- Point `BR_INSTANCE_URL` at your real instance (HTTPS), set `trackingDomain`
  if it has a short-link domain, connect Google Play to it as in
  [Set up](#set-up), and prebuild again.
- Optional: set up Real-time developer notifications (Pub/Sub) on the instance, as in
  [Report the purchase](#report-the-purchase), as a safety net for reports that never arrive.
- Promote the app from the testing track to production in Play Console.

## Clean up

```sh
npm run instance:stop
```

This stops the local instance and deletes its local data. Deactivate the
products in Play Console if you created them only for this sample.

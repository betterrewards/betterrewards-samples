# BetterRewards with Paddle Billing

Sell through Paddle and pay a commission to the partner who sent the buyer. Works for subscriptions and
for one-time payments; this small Next.js app sells both.

## What you need to do

1. [**Add the snippet**](#1-add-the-snippet) to your site. It remembers which partner sent the visitor.
2. [**Send the click id to checkout**](#2-send-the-click-id-to-checkout): one field, or
   nothing to add with `paddle_button`.
3. [**Connect Paddle**](#3-connect-paddle) to your BetterRewards instance, so it learns about payments.

```
partner's link       your site             Paddle checkout       BetterRewards
?via=alice      →    keeps a click id  →   carries the id   →    credits Alice
```

## What do you sell?

The steps are the same for both. This is all that differs:

| | Subscription | One-time payment |
| --- | --- | --- |
| In Paddle | A price with a billing cycle | A price without one |
| In your code | Its price id | Its price id, nothing else changes |
| The partner earns on | The first payment and renewals | That one payment |
| In this sample, at 20% | $20 a month: $4 each month | $50 once: $10 once |

Your program sets how many renewals count. Refund a payment while its commission is still pending, and
the commission is taken back.

## 1. Add the snippet

Once, in the root layout ([`app/layout.tsx`](app/layout.tsx)):

```tsx
import Script from "next/script";

<body>
  {/* Records a ?via=<code> visit and stores the click id in the betterrewards_referral cookie. */}
  <Script src={`${instanceUrl}/v1/br.js`} strategy="afterInteractive" />
  …
</body>
```

`instanceUrl` is the address of your BetterRewards instance.

## 2. Send the click id to checkout

There are two ways to open the checkout. Take the one you use:

| | Use it when | Code you add |
| --- | --- | --- |
| [Way 1](#way-1-paddlecheckoutopen) | You open the checkout from your own JavaScript | One `customData` field |
| [Way 2](#way-2-paddle_button) | You use Paddle's HTML button | None |

Both need Paddle.js on the page, as always with Paddle ([`app/buy.tsx`](app/buy.tsx)):

```tsx
/** Initialises Paddle.js once, for both ways below. */
function loadPaddle(token: string) {
  paddlePromise ??= initializePaddle({
    token,
    environment: token.startsWith("test_") ? "sandbox" : "production",
    checkout: { settings: { successUrl: `${location.origin}/success` } },
  });
  return paddlePromise;
}
```

### Way 1: Paddle.Checkout.open

Open the checkout with the stored click id as `customData` ([`app/buy.tsx`](app/buy.tsx)):

```tsx
function openCheckout() {
  const clickId = window.BetterRewards?.getClickId();
  paddle?.Checkout.open({
    items: [{ priceId, quantity: 1 }],
    // Credits the partner. Paddle copies it to a subscription, so renewals count too.
    ...(clickId ? { customData: { betterrewards_referral: clickId } } : {}),
  });
}
```

`priceId` decides what is sold: a price with a billing cycle is a subscription, a price without one is
a one-time payment.

### Way 2: paddle_button

```tsx
<a href="#" className="paddle_button link" data-items={JSON.stringify(items)}>
  {label}
</a>
```

`items` holds the price id, as in way 1. The snippet adds the click id to the button when someone
clicks it.

## 3. Connect Paddle

Open **Integrations → Paddle** in the admin, paste the same API key as `PADDLE_API_KEY` in
`.env.local`, and save. The instance checks it and creates its own webhook.

## Run this sample

You need Node 24, a Paddle sandbox account, and Docker for the local instance.

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-paddle
npm install
cp .env.example .env.local
```

Add your test client token and API key (`PADDLE_CLIENT_TOKEN` and `PADDLE_API_KEY`) in
`.env.local`. In Paddle, set a default payment link once under Checkout → Checkout settings: Paddle
opens no checkout without it. Then:

```sh
npm run setup      # creates both test products, and writes their price ids
npm run instance   # starts BetterRewards on this computer
```

Connect Paddle in its admin, as in [step 3](#3-connect-paddle). Then:

```sh
npm run dev
```

1. Open <http://localhost:3531/?via=alice>: you arrive from Alice's link.
2. Click **Subscribe** or **Buy once**, and pay with the test card `4242 4242 4242 4242` (CVV `100`).
3. Find Alice's commission under **Commissions** in the admin: $4.00 for the subscription, $10.00 for
   the one-time payment.

`npm run instance` prints the admin's address and an inbox: sign in as `owner@example.test`, and the
sign-in link arrives in that inbox. Its program has two partners, `alice` and `bob`, at 20%. **The
local instance is publicly reachable through a Cloudflare tunnel while it runs.**

**Already have an instance?** Copy only this folder, set `BR_INSTANCE_URL` in `.env.local`, skip
`npm run instance`, and use one of your partners' codes instead of `alice`:

```sh
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-paddle
```

## Go live

Use a live client token and API key, and live price ids. Paddle switches between sandbox and
production with the token. Create the live products and prices in Paddle yourself (`npm run setup`
only creates test ones and refuses live keys), fill in the price ids, and connect Paddle in the admin
with the live API key. The snippet does not change.

## Clean up

```sh
npm run setup -- remove   # archives the test products, and clears their price ids
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions keep renewing in your Paddle test account until you cancel them there.

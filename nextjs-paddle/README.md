# BetterRewards with Paddle Billing

A small Next.js app that sells one subscription through Paddle Billing and credits the partner who sent the
buyer.

## How to use

Copy this folder into a new project and run it against your own BetterRewards instance:

```sh
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-paddle
```

No instance yet? Clone the main repository and this one next to each other; `npm run instance`
then starts a local one:

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-paddle
```

[Run this sample](#run-this-sample) has the rest of the steps for both.

## Choose your way

| | Use it when | Code you add |
| --- | --- | --- |
| [Way 1: Paddle.Checkout.open](#way-1-paddlecheckoutopen) | You open the checkout from your own JavaScript | The snippet, and one metadata field |
| [Way 2: paddle_button](#way-2-paddle_button) | You use Paddle’s HTML button and write no JavaScript | Only the snippet |

Both ways credit the first payment and every renewal.

Selling something once instead of a subscription? Use a one-time price instead; the code stays the
same.

## Set up

Both ways need the tracking snippet once. Add it to the root layout (see
[`app/layout.tsx`](app/layout.tsx)):

```tsx
import Script from "next/script";

<body>
  {/* Records a ?via=<code> visit and stores the click id in the betterrewards_referral cookie. */}
  <Script src={`${instanceUrl}/v1/br.js`} strategy="afterInteractive" />
  …
</body>
```

`instanceUrl` is the address of your BetterRewards instance. When someone arrives from a partner's
link (`?via=<code>`), the snippet records the click and keeps its id in the `betterrewards_referral`
cookie.

Connect Paddle Billing to the instance: open **Integrations → Paddle** in the admin, paste the
same API key as `PADDLE_API_KEY` in `.env.local`, and save. The instance checks it and creates its
own webhook.

## Way 1: Paddle.Checkout.open

Paddle opens its checkout in the browser, so this way needs no route of our own. Initialise
Paddle.js once, in [`app/buy.tsx`](app/buy.tsx):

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

Then open the checkout with the stored click id as `customData`:

```tsx
  function openCheckout() {
    const clickId = window.BetterRewards?.getClickId();
    paddle?.Checkout.open({
      items: [{ priceId, quantity: 1 }],
      // Paddle copies this to the subscription, so renewals are credited too.
      ...(clickId ? { customData: { betterrewards_referral: clickId } } : {}),
    });
  }
```

**What happens to the referral:** the button reads the click id from the cookie and sends it as
`customData`. Paddle includes it when it reports the payment to your instance, and the instance credits the
partner. Without a referral the checkout opens as usual.

## Way 2: paddle_button

Write Paddle's own button. Besides the snippet you only need Paddle.js on the page, as on any page
with this button; here `loadPaddle` in [`app/buy.tsx`](app/buy.tsx) loads it.

```tsx
<a href="#" className="paddle_button link" data-items={JSON.stringify(items)}>
  paddle_button
</a>
```

**What happens to the referral:** the snippet adds the click id to the button when someone clicks
it. The rest is the same as in way 1.

## Run this sample

You need Node 24, a Paddle sandbox account, and Docker for the local instance.

```sh
npm install
cp .env.example .env.local
```

Add your test client token and API key (`PADDLE_CLIENT_TOKEN` and `PADDLE_API_KEY`) in
`.env.local`. In Paddle, set a default payment link once under Checkout → Checkout settings: Paddle
opens no checkout without it. Then:

```sh
npm run setup   # creates the $20/month test product, and writes its price id
npm run instance
```

With the instance running, connect Paddle Billing in the admin as described in
[Set up](#set-up), then:

```sh
npm run dev
```

The local instance seeds a program with two partners, `alice` and `bob`, at 20% commission. It
prints its address and an inbox: sign in as `owner@example.test`, and the sign-in link arrives in
that inbox. **The local instance is publicly reachable through a Cloudflare tunnel while it
runs.**

Open <http://localhost:3531/?via=alice>, buy with the test card `4242 4242 4242 4242` (CVV `100`),
and find Alice’s commission under **Commissions**: it shows $4.00 (20% of $20).

**With your own instance:** set `BR_INSTANCE_URL` in `.env.local` to it, skip `npm run instance`, and
use one of its partner codes instead of `alice`.

## Go live

Use live keys and ids: a live client token and API key, and a live price id as `PADDLE_PRICE_ID`.
Paddle switches between sandbox and production with the token. Create the live product and price
in Paddle yourself (`npm run setup` only creates test ones and refuses live keys), fill in the
price id, and connect Paddle Billing in the admin with the live API key so the instance creates
its own webhook. The snippet does not change.

## Clean up

```sh
npm run setup -- remove   # archives the test product, and clears its price id
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions keep renewing in your Paddle Billing test account until you cancel them there.

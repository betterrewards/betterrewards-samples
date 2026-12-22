# BetterRewards with Dodo Payments

A small Next.js app that sells one subscription through Dodo Payments and credits the partner who sent the
buyer.

## How to use

Copy this folder into a new project and run it against your own BetterRewards instance:

```sh
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-dodo-payments
```

No instance yet? Clone the main repository and this one next to each other; `npm run instance`
then starts a local one:

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-dodo-payments
```

[Run this sample](#run-this-sample) has the rest of the steps for both.

## Choose your way

| | Use it when | Code you add |
| --- | --- | --- |
| [Way 1: Checkout from your server](#way-1-checkout-from-your-server) | You create the checkout session through Dodo’s API | The snippet, and one metadata field |
| [Way 2: Payment link](#way-2-payment-link) | You link to a Dodo payment link | Only the snippet |

Both ways credit the first payment and every renewal.

Selling something once instead of a subscription? Use a one-time product instead; the code stays the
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

Connect Dodo Payments to the instance: open **Integrations → Dodo Payments** in the admin, paste
the same API key as `DODO_API_KEY` in `.env.local`, and save. The instance checks it and creates
its own webhook.

## Way 1: Checkout from your server

Copy [`app/checkout/route.ts`](app/checkout/route.ts):

```ts
import { cookies } from "next/headers";

export async function POST() {
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const response = await fetch(`${process.env.DODO_API_URL}/checkouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.DODO_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      product_cart: [{ product_id: process.env.DODO_PRODUCT_ID, quantity: 1 }],
      return_url: `${process.env.SITE_URL}/success`,
      // Dodo copies this to the subscription, so renewals are credited too.
      metadata: clickId ? { betterrewards_referral: clickId } : {},
    }),
  });
  if (!response.ok) throw new Error(`Dodo Payments: ${response.status} ${await response.text()}`);

  const checkout: { checkout_url: string } = await response.json();
  return Response.redirect(checkout.checkout_url, 303);
}
```

**What happens to the referral:** the route reads the click id from the cookie and sends it as
`metadata`. Dodo Payments includes it when it reports the payment to your instance, and the instance credits the
partner. Without a referral the checkout opens as usual.

## Way 2: Payment link

Put a Dodo Payments payment link on your page. The [snippet](#set-up) is all the code you need.

```tsx
<a href={paymentLink}>Payment link</a>
```

**What happens to the referral:** the snippet adds the click id to the link when someone clicks it.
The rest is the same as in way 1.

## Run this sample

You need Node 24, a test-mode Dodo Payments account, and Docker for the local instance.

```sh
npm install
cp .env.example .env.local
```

Add your test API key as `DODO_API_KEY` in `.env.local`, then:

```sh
npm run setup   # creates the $20/month test product and payment link, and writes their ids
npm run instance
```

With the instance running, connect Dodo Payments in the admin as described in [Set up](#set-up),
then:

```sh
npm run dev
```

The local instance seeds a program with two partners, `alice` and `bob`, at 20% commission. It
prints its address and an inbox: sign in as `owner@example.test`, and the sign-in link arrives in
that inbox. **The local instance is publicly reachable through a Cloudflare tunnel while it
runs.**

Open <http://localhost:3534/?via=alice>, buy with the test card `4242 4242 4242 4242` (`06/32`, CVV
`123`), and find Alice’s commission under **Commissions**: it shows $4.00 (20% of $20).

**With your own instance:** set `BR_INSTANCE_URL` in `.env.local` to it, skip `npm run instance`, and
use one of its partner codes instead of `alice`.

## Go live

Use live keys, ids and links, and set `DODO_API_URL=https://live.dodopayments.com` in `.env.local`
(see [`.env.example`](.env.example)). Create the live product and payment link in Dodo Payments
yourself (`npm run setup` only creates test ones and refuses live keys), fill in their ids, and
connect Dodo Payments in the admin with the live API key so the instance creates its own webhook.
The snippet does not change.

## Clean up

```sh
npm run setup -- remove   # archives the test product and payment link, and clears their ids
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions keep renewing in your Dodo Payments test account until you cancel them there.

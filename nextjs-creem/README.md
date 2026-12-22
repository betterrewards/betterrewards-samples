# BetterRewards with Creem

A small Next.js app that sells one subscription through Creem and credits the partner who sent the
buyer.

## How to use

Copy this folder into a new project and run it against your own BetterRewards instance:

```sh
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-creem
```

No instance yet? Clone the main repository and this one next to each other; `npm run instance`
then starts a local one:

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-creem
```

[Run this sample](#run-this-sample) has the rest of the steps for both.

## Choose your way

| | Use it when | Code you add |
| --- | --- | --- |
| [Way 1: Checkout from your server](#way-1-checkout-from-your-server) | You create the checkout through Creem’s API | The snippet, and one metadata field |
| [Way 2: Payment link](#way-2-payment-link) | You link to a Creem payment link | Only the snippet |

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

Connect Creem to the instance: open **Integrations → Creem** in the admin, paste the same API key
as `CREEM_API_KEY` in `.env.local`, choose the **sandbox** environment for a test key, and save.
The instance checks it and creates its own webhook.

## Way 1: Checkout from your server

Copy [`app/checkout/route.ts`](app/checkout/route.ts):

```ts
import { cookies } from "next/headers";

export async function POST() {
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const response = await fetch(`${process.env.CREEM_API_URL}/v1/checkouts`, {
    method: "POST",
    headers: { "x-api-key": process.env.CREEM_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({
      product_id: process.env.CREEM_PRODUCT_ID,
      success_url: `${process.env.SITE_URL}/success`,
      // Creem keeps this on the subscription, so renewals are credited too.
      metadata: clickId ? { betterrewards_referral: clickId } : {},
    }),
  });
  if (!response.ok) throw new Error(`Creem: ${response.status} ${await response.text()}`);

  const checkout: { checkout_url: string } = await response.json();
  return Response.redirect(checkout.checkout_url, 303);
}
```

**What happens to the referral:** the route reads the click id from the cookie and sends it as
`metadata`. Creem includes it when it reports the payment to your instance, and the instance credits the
partner. Without a referral the checkout opens as usual.

## Way 2: Payment link

Put a Creem payment link on your page. The [snippet](#set-up) is all the code you need.

```tsx
<a href={paymentLink}>Payment link</a>
```

Creem shows its own page after the payment.

**What happens to the referral:** the snippet adds the click id to the link when someone clicks it.
The rest is the same as in way 1.

## Run this sample

You need Node 24, a test-mode Creem account, and Docker for the local instance.

```sh
npm install
cp .env.example .env.local
```

Add your test API key as `CREEM_API_KEY` in `.env.local`, then:

```sh
npm run setup   # creates the $20/month test product, and writes its id and payment link
npm run instance
```

With the instance running, connect Creem in the admin as described in [Set up](#set-up), then:

```sh
npm run dev
```

The local instance seeds a program with two partners, `alice` and `bob`, at 20% commission. It
prints its address and an inbox: sign in as `owner@example.test`, and the sign-in link arrives in
that inbox. **The local instance is publicly reachable through a Cloudflare tunnel while it
runs.**

Open <http://localhost:3533/?via=alice>, buy with the test card `4111 1111 1111 1111` (any future
date, any CVV), and find Alice’s commission under **Commissions**: it shows $4.00 (20% of $20).

**With your own instance:** set `BR_INSTANCE_URL` in `.env.local` to it, skip `npm run instance`, and
use one of its partner codes instead of `alice`.

## Go live

Use live keys, ids and links, and set `CREEM_API_URL=https://api.creem.io` in `.env.local` (see
[`.env.example`](.env.example)). Create the live product in Creem yourself (`npm run setup` only
creates test ones and refuses live keys), fill in its id and payment link, and connect Creem in the
admin with the live API key so the instance creates its own webhook. The snippet does not change.

## Clean up

```sh
npm run setup -- remove   # archives the test product, and clears its id and payment link
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions keep renewing in your Creem test account until you cancel them there.

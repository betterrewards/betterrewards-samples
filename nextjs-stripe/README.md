# BetterRewards with Stripe

A small Next.js app that sells one subscription through Stripe and credits the partner who sent the
buyer.

## How to use

Copy this folder into a new project and run it against your own BetterRewards instance:

```sh
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-stripe
```

No instance yet? Clone the main repository and this one next to each other; `npm run instance`
then starts a local one:

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-stripe
```

[Run this sample](#run-this-sample) has the rest of the steps for both.

## Choose your way

| | Use it when | Code you add |
| --- | --- | --- |
| [Way 1: Checkout Session from your server](#way-1-checkout-session-from-your-server) | You create the Checkout Session in code | The snippet, and one metadata field |
| [Way 2: Payment Link](#way-2-payment-link) | You share or link to a Stripe Payment Link | Only the snippet |

Both ways credit the first payment and every renewal.

Selling something once instead of a subscription? Use a one-time price instead and, in Way 1, set
`mode: "payment"`. Nothing else changes.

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

Connect Stripe to the instance. With the local instance below, Stripe is connected automatically.
With your own instance, open **Integrations → Stripe** in the admin, paste a restricted key and
connect: the instance checks it and creates its own webhook. The key's permissions are listed in the
[Stripe setup guide](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/stripe-setup.md).

## Way 1: Checkout Session from your server

Copy [`app/checkout/route.ts`](app/checkout/route.ts):

```ts
import { cookies } from "next/headers";
import Stripe from "stripe";
import { partnerPromotionCode } from "@/lib/partner-discount";

export async function POST() {
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const promotionCode = await partnerPromotionCode(clickId);

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: process.env.STRIPE_PRICE_ID!, quantity: 1 }],
    success_url: `${process.env.SITE_URL}/success`,
    cancel_url: process.env.SITE_URL,
    // Credits the partner for this payment and every renewal.
    metadata: clickId ? { betterrewards_referral: clickId } : {},
    // Optional: apply the partner's discount, or let the buyer type a code.
    ...(promotionCode
      ? { discounts: [{ promotion_code: promotionCode }] }
      : { allow_promotion_codes: true }),
  });

  return Response.redirect(session.url!, 303);
}
```

**What happens to the referral:** the route reads the click id from the cookie and sends it as
`metadata`. Stripe includes it when it reports the payment to your instance, and the instance credits the
partner. Without a referral the checkout opens as usual.

## Way 2: Payment Link

Put a Stripe Payment Link on your page. The [snippet](#set-up) is all the code you need.

```tsx
<a href={paymentLink}>Payment Link</a>
```

**What happens to the referral:** the snippet adds the click id to the link when someone clicks it.
The rest is the same as in way 1.

## Partner discounts

Optional: if a program gives customers a discount, the instance makes a Stripe coupon and a
promotion code for each partner. Way 1 applies the referring partner’s code (see the `discounts`
lines above, and [`lib/partner-discount.ts`](lib/partner-discount.ts)), or lets the buyer type a
code when there is none.

## Run this sample

You need Node 24, a test-mode Stripe account, and Docker for the local instance.

```sh
npm install
cp .env.example .env.local
```

Add your test secret key as `STRIPE_SECRET_KEY` in `.env.local`, then:

```sh
npm run setup   # creates the $20/month test product and Payment Link, and writes their ids
npm run instance
npm run dev
```

The local instance seeds a program with two partners, `alice` and `bob`, at 20% commission. It
prints its address and an inbox: sign in as `owner@example.test`, and the sign-in link arrives in
that inbox. **The local instance is publicly reachable through a Cloudflare tunnel while it
runs.** Stripe is connected automatically, through the Stripe CLI.

Open <http://localhost:3530/?via=alice>, buy with the test card `4242 4242 4242 4242` (any future
date, any CVC), and find Alice’s commission under **Commissions**: it shows $4.00 (20% of $20).

**With your own instance:** set `BR_INSTANCE_URL` in `.env.local` to it, skip `npm run instance`, and
use one of its partner codes instead of `alice`.

## Go live

Use live keys, ids and links: a live secret key, price and Payment Link, `BR_INSTANCE_URL` set to
your live instance, and `SITE_URL` set to where this app runs live. Create the live product,
price and Payment Link in Stripe yourself (`npm run setup` only creates test ones and refuses live
keys), fill in their ids, and connect Stripe in the admin with a live restricted key so the instance
creates its own webhook. Stripe switches between test and live with the key. The snippet does not change.

## Clean up

```sh
npm run setup -- remove   # archives the test product and Payment Link, and clears their ids
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions keep renewing in your Stripe test account until you cancel them there.

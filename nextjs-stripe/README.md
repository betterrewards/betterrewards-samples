# BetterRewards with Stripe

Sell through Stripe and pay a commission to the partner who sent the buyer. Works for subscriptions and
for one-time payments; this small Next.js app sells both.

## What you need to do

1. [**Add the snippet**](#1-add-the-snippet) to your site. It remembers which partner sent the visitor.
2. [**Send the click id to checkout**](#2-send-the-click-id-to-checkout): one field, or
   nothing to add with a Payment Link.
3. [**Connect Stripe**](#3-connect-stripe) to your BetterRewards instance, so it learns about payments.

```
partner's link       your site             Stripe checkout       BetterRewards
?via=alice      →    keeps a click id  →   carries the id   →    credits Alice
```

## What do you sell?

The steps are the same for both. This is all that differs:

| | Subscription | One-time payment |
| --- | --- | --- |
| In Stripe | A recurring price | A one-time price |
| In your code | `mode: "subscription"` | `mode: "payment"` |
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
| [Way 1](#way-1-checkout-session-from-your-server) | You create the Checkout Session in code | One `metadata` field |
| [Way 2](#way-2-payment-link) | You link to a Stripe Payment Link | None |

### Way 1: Checkout Session from your server

Copy [`app/checkout/route.ts`](app/checkout/route.ts). It sells both; `once` marks what differs:

```ts
import { cookies } from "next/headers";
import Stripe from "stripe";
import { partnerPromotionCode } from "@/lib/partner-discount";

export async function POST(request: Request) {
  // Which button was clicked. Sell only one of the two? Keep its value below and drop this line.
  const once = (await request.formData()).get("plan") === "once";
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const promotionCode = await partnerPromotionCode(clickId);

  const session = await stripe.checkout.sessions.create({
    mode: once ? "payment" : "subscription",
    line_items: [
      {
        price: once ? process.env.STRIPE_ONE_TIME_PRICE_ID! : process.env.STRIPE_PRICE_ID!,
        quantity: 1,
      },
    ],
    success_url: `${process.env.SITE_URL}/success`,
    cancel_url: process.env.SITE_URL,
    // Credits the partner: for the one payment, or for the first one and every renewal.
    metadata: clickId ? { betterrewards_referral: clickId } : {},
    // Optional: apply the partner's discount, or let the buyer type a code.
    ...(promotionCode
      ? { discounts: [{ promotion_code: promotionCode }] }
      : { allow_promotion_codes: true }),
  });

  return Response.redirect(session.url!, 303);
}
```

Without a referral the checkout opens as usual.

No Checkout, but your own payment form for a one-time price? Put the same `metadata` on the
PaymentIntent.

### Way 2: Payment Link

```tsx
<a href={paymentLink}>Payment Link</a>
```

A link to a one-time price works the same as one to a subscription. The snippet adds the click id
to the link when someone clicks it.

## 3. Connect Stripe

Open **Integrations → Stripe** in the admin, paste a restricted key and connect. The instance checks it
and creates its own webhook. The key's permissions are listed in the
[Stripe setup guide](https://github.com/betterrewards/betterrewards/blob/main/docs/guides/stripe-setup.md).

The local instance below connects Stripe by itself.

## Partner discounts

Optional: if a program gives customers a discount, the instance makes a Stripe coupon and a
promotion code for each partner. Way 1 applies the referring partner's code to both products (see the
`discounts` lines above, and [`lib/partner-discount.ts`](lib/partner-discount.ts)), or lets the buyer
type a code when there is none.

## Run this sample

You need Node 24, a test-mode Stripe account, and Docker for the local instance.

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-stripe
npm install
cp .env.example .env.local
```

Add your test secret key as `STRIPE_SECRET_KEY` in `.env.local`, then:

```sh
npm run setup      # creates both test products and their Payment Links, and writes their ids
npm run instance   # starts BetterRewards on this computer and connects Stripe
npm run dev
```

1. Open <http://localhost:3530/?via=alice>: you arrive from Alice's link.
2. Click **Subscribe** or **Buy once**, and pay with the test card `4242 4242 4242 4242` (any future
   date, any CVC).
3. Find Alice's commission under **Commissions** in the admin: $4.00 for the subscription, $10.00 for
   the one-time payment.

`npm run instance` prints the admin's address and an inbox: sign in as `owner@example.test`, and the
sign-in link arrives in that inbox. Its program has two partners, `alice` and `bob`, at 20%. **The
local instance is publicly reachable through a Cloudflare tunnel while it runs.**

**Already have an instance?** Copy only this folder, set `BR_INSTANCE_URL` in `.env.local`, skip
`npm run instance`, and use one of your partners' codes instead of `alice`:

```sh
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-stripe
```

## Go live

Use live keys, ids and links: a live secret key, prices and Payment Links, `BR_INSTANCE_URL` set to
your live instance, and `SITE_URL` set to where this app runs live. Create the live products, prices
and Payment Links in Stripe yourself (`npm run setup` only creates test ones and refuses live keys),
fill in their ids, and connect Stripe in the admin with a live restricted key. The snippet does not
change.

## Clean up

```sh
npm run setup -- remove   # archives the test products and Payment Links, and clears their ids
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions keep renewing in your Stripe test account until you cancel them there.

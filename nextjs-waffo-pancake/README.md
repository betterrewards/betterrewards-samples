# BetterRewards with Waffo Pancake

Sell through Waffo Pancake and pay a commission to the partner who sent the buyer. Works for
subscriptions and for one-time payments; this small Next.js app sells both.

## What you need to do

1. [**Add the snippet**](#1-add-the-snippet) to your site. It remembers which partner sent the visitor.
2. [**Send the partner to checkout**](#2-send-the-partner-to-checkout): one field, or the partner's
   discount code on a product link.
3. [**Connect Waffo Pancake**](#3-connect-waffo-pancake) to your BetterRewards instance, so it learns
   about payments.

```
partner's link       your site             Waffo checkout        BetterRewards
?via=alice      →    keeps a click id  →   carries the id   →    credits Alice
```

## What do you sell?

The steps are the same for both. This is all that differs:

| | Subscription | One-time payment |
| --- | --- | --- |
| In Waffo Pancake | A subscription product billed monthly | A one-time product |
| In your code | Its product id | Its product id, nothing else changes |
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

## 2. Send the partner to checkout

There are two ways to open the checkout. Take the one you use:

| | Use it when | Code you add | Credits the partner |
| --- | --- | --- | --- |
| [Way 1](#way-1-checkout-from-your-server) | You create the checkout with Waffo Pancake's API | One `metadata` field | Always |
| [Way 2](#way-2-product-link) | You link to a Waffo Pancake product | One small component | Only if your program gives customers a discount |

### Way 1: Checkout from your server

Copy [`app/checkout/route.ts`](app/checkout/route.ts). It sells both; `once` marks what differs:

```ts
import { cookies } from "next/headers";
import { WaffoPancake } from "@waffo/pancake-ts";

export async function POST(request: Request) {
  // Which button was clicked. Sell only one of the two? Keep its value below and drop this line.
  const once = (await request.formData()).get("plan") === "once";
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const waffo = new WaffoPancake({
    merchantId: process.env.WAFFO_MERCHANT_ID!,
    privateKey: process.env.WAFFO_PRIVATE_KEY!,
  });

  const session = await waffo.checkout.createSession({
    productId: once ? process.env.WAFFO_ONE_TIME_PRODUCT_ID! : process.env.WAFFO_PRODUCT_ID!,
    currency: "USD",
    successUrl: `${process.env.SITE_URL}/success`,
    // Credits the partner. Waffo Pancake keeps it on a subscription, so renewals count too.
    metadata: clickId ? { betterrewards_referral: clickId } : {},
    // Optional: let the buyer type a partner's code.
    allowPromotionCodes: true,
  });

  return Response.redirect(session.checkoutUrl, 303);
}
```

Without a referral the checkout opens as usual.

### Way 2: Product link

A product link cannot carry the click id. It can carry a discount code, and every partner of a program
with a **Customer discount** has one. [`app/product-link.tsx`](app/product-link.tsx) asks the snippet
for the code of the partner who sent the visitor, and adds it to the link:

```tsx
const promotion = await window.BetterRewards?.getPromotionCode();
const link = new URL(href);
if (promotion) link.searchParams.set("discount_code", promotion.code);
```

The buyer sees the discount in the checkout, and the partner is credited. A link to a one-time product
works the same as one to a subscription. **If the program has no discount, the link stays as it is and
the partner earns nothing: use way 1.**

## 3. Connect Waffo Pancake

Open **Integrations → Waffo Pancake** in the admin, enter the same merchant ID and private key as in
`.env.local` (and the store ID, if you have several stores), and save. The instance checks them, sees
whether the key is a test or a live one, and creates its own webhook.

## Run this sample

You need Node 24, a Waffo Pancake account, and Docker for the local instance.

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-waffo-pancake
npm install
cp .env.example .env.local
```

In Waffo Pancake, open **API & Development → API Keys** and create a key for the test environment. Put
your merchant ID (`MER_…`, on the same page) and the content of the key file, on one line, in
`.env.local` as `WAFFO_MERCHANT_ID` and `WAFFO_PRIVATE_KEY`. Then:

```sh
npm run setup      # creates both test products, and writes their ids and product links
npm run instance   # starts BetterRewards on this computer
```

Connect Waffo Pancake in its admin, as in [step 3](#3-connect-waffo-pancake). Then:

```sh
npm run dev
```

1. Open <http://localhost:3535/?via=alice>: you arrive from Alice's link.
2. Click **Subscribe** or **Buy once** under way 1, and pay with the test card `4576 7500 0000 0110`
   (any future date, any CVV).
3. Find Alice's commission under **Commissions** in the admin: $4.00 for the subscription, $10.00 for
   the one-time payment.

To try way 2, create a program with a **Customer discount** in the admin, add a partner to it, and open
the sample with that partner's code instead of `alice`. The commission is 20% of what the buyer paid
after the discount, if you kept 20%.

`npm run instance` prints the admin's address and an inbox: sign in as `owner@example.test`, and the
sign-in link arrives in that inbox. Its program has two partners, `alice` and `bob`, at 20%. **The
local instance is publicly reachable through a Cloudflare tunnel while it runs.**

**Already have an instance?** Copy only this folder, set `BR_INSTANCE_URL` in `.env.local`, skip
`npm run instance`, and use one of your partners' codes instead of `alice`:

```sh
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-waffo-pancake
```

## Go live

Use a live key, and live ids and links, in `.env.local` (see [`.env.example`](.env.example)); there is
no address to change, because the key itself is for test or live. Publish your products to live in Waffo
Pancake (`npm run setup` only creates test ones and refuses live keys), copy their product links without
`test=true`, and connect Waffo Pancake in the admin with the live key. The snippet does not change.

## Clean up

```sh
npm run setup -- remove   # deactivates the test products, and clears their ids and links
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions stay in your Waffo Pancake test account until you cancel them there.

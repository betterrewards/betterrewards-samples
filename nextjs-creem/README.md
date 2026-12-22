# BetterRewards with Creem

Sell through Creem and pay a commission to the partner who sent the buyer. Works for subscriptions and
for one-time payments; this small Next.js app sells both.

## What you need to do

1. [**Add the snippet**](#1-add-the-snippet) to your site. It remembers which partner sent the visitor.
2. [**Send the click id to checkout**](#2-send-the-click-id-to-checkout): one field, or
   nothing to add with a payment link.
3. [**Connect Creem**](#3-connect-creem) to your BetterRewards instance, so it learns about payments.

```
partner's link       your site             Creem checkout        BetterRewards
?via=alice      →    keeps a click id  →   carries the id   →    credits Alice
```

## What do you sell?

The steps are the same for both. This is all that differs:

| | Subscription | One-time payment |
| --- | --- | --- |
| In Creem | A product billed monthly | A product billed once |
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

## 2. Send the click id to checkout

There are two ways to open the checkout. Take the one you use:

| | Use it when | Code you add |
| --- | --- | --- |
| [Way 1](#way-1-checkout-from-your-server) | You create the checkout through Creem's API | One `metadata` field |
| [Way 2](#way-2-payment-link) | You link to a Creem payment link | None |

### Way 1: Checkout from your server

Copy [`app/checkout/route.ts`](app/checkout/route.ts). It sells both; `once` marks what differs:

```ts
import { cookies } from "next/headers";

export async function POST(request: Request) {
  // Which button was clicked. Sell only one of the two? Keep its value below and drop this line.
  const once = (await request.formData()).get("plan") === "once";
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const response = await fetch(`${process.env.CREEM_API_URL}/v1/checkouts`, {
    method: "POST",
    headers: { "x-api-key": process.env.CREEM_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({
      product_id: once ? process.env.CREEM_ONE_TIME_PRODUCT_ID : process.env.CREEM_PRODUCT_ID,
      success_url: `${process.env.SITE_URL}/success`,
      // Credits the partner. Creem keeps it on a subscription, so renewals count too.
      metadata: clickId ? { betterrewards_referral: clickId } : {},
    }),
  });
  if (!response.ok) throw new Error(`Creem: ${response.status} ${await response.text()}`);

  const checkout: { checkout_url: string } = await response.json();
  return Response.redirect(checkout.checkout_url, 303);
}
```

Without a referral the checkout opens as usual.

### Way 2: Payment link

```tsx
<a href={paymentLink}>Payment link</a>
```

A link to a one-time product works the same as one to a subscription. The snippet adds the click id
to the link when someone clicks it.

Creem shows its own page after the payment.

## 3. Connect Creem

Open **Integrations → Creem** in the admin, paste the same API key as `CREEM_API_KEY` in
`.env.local`, choose the **sandbox** environment for a test key, and save. The instance checks it and
creates its own webhook.

## Run this sample

You need Node 24, a test-mode Creem account, and Docker for the local instance.

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-creem
npm install
cp .env.example .env.local
```

Add your test API key as `CREEM_API_KEY` in `.env.local`, then:

```sh
npm run setup      # creates both test products, and writes their ids and payment links
npm run instance   # starts BetterRewards on this computer
```

Connect Creem in its admin, as in [step 3](#3-connect-creem). Then:

```sh
npm run dev
```

1. Open <http://localhost:3533/?via=alice>: you arrive from Alice's link.
2. Click **Subscribe** or **Buy once**, and pay with the test card `4111 1111 1111 1111` (any future
   date, any CVV).
3. Find Alice's commission under **Commissions** in the admin: $4.00 for the subscription, $10.00 for
   the one-time payment.

`npm run instance` prints the admin's address and an inbox: sign in as `owner@example.test`, and the
sign-in link arrives in that inbox. Its program has two partners, `alice` and `bob`, at 20%. **The
local instance is publicly reachable through a Cloudflare tunnel while it runs.**

**Already have an instance?** Copy only this folder, set `BR_INSTANCE_URL` in `.env.local`, skip
`npm run instance`, and use one of your partners' codes instead of `alice`:

```sh
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-creem
```

## Go live

Use a live API key, live ids and links, and set `CREEM_API_URL=https://api.creem.io` in
`.env.local` (see [`.env.example`](.env.example)). Create the live products in Creem yourself
(`npm run setup` only creates test ones and refuses live keys), fill in their ids and payment links,
and connect Creem in the admin with the live API key. The snippet does not change.

## Clean up

```sh
npm run setup -- remove   # archives the test products, and clears their ids and payment links
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions keep renewing in your Creem test account until you cancel them there.

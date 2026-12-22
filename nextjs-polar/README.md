# BetterRewards with Polar

Sell through Polar and pay a commission to the partner who sent the buyer. Works for subscriptions and
for one-time payments; this small Next.js app sells both.

## What you need to do

1. [**Add the snippet**](#1-add-the-snippet) to your site. It remembers which partner sent the visitor.
2. [**Send the click id to checkout**](#2-send-the-click-id-to-checkout): one field, or
   nothing to add with a Checkout Link.
3. [**Connect Polar**](#3-connect-polar) to your BetterRewards instance, so it learns about payments.

```
partner's link       your site             Polar checkout        BetterRewards
?via=alice      →    keeps a click id  →   carries the id   →    credits Alice
```

## What do you sell?

The steps are the same for both. This is all that differs:

| | Subscription | One-time payment |
| --- | --- | --- |
| In Polar | A product billed monthly | A product billed once |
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
| [Way 1](#way-1-checkout-from-your-server) | You create the checkout through Polar's API | One `metadata` field |
| [Way 2](#way-2-checkout-link) | You link to a Polar Checkout Link | None |

### Way 1: Checkout from your server

Copy [`app/checkout/route.ts`](app/checkout/route.ts). It sells both; `once` marks what differs:

```ts
import { cookies } from "next/headers";

export async function POST(request: Request) {
  // Which button was clicked. Sell only one of the two? Keep its value below and drop this line.
  const once = (await request.formData()).get("plan") === "once";
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const response = await fetch(`${process.env.POLAR_API_URL}/v1/checkouts/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.POLAR_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      products: [once ? process.env.POLAR_ONE_TIME_PRODUCT_ID : process.env.POLAR_PRODUCT_ID],
      success_url: `${process.env.SITE_URL}/success`,
      // Credits the partner. Polar copies it to the order and the subscription, so renewals count too.
      metadata: clickId ? { betterrewards_referral: clickId } : {},
    }),
  });
  if (!response.ok) throw new Error(`Polar: ${response.status} ${await response.text()}`);

  const checkout: { url: string } = await response.json();
  return Response.redirect(checkout.url, 303);
}
```

Without a referral the checkout opens as usual.

### Way 2: Checkout Link

```tsx
<a href={checkoutLink}>Checkout Link</a>
```

A link to a one-time product works the same as one to a subscription. The snippet adds the click id
to the link when someone clicks it.

## 3. Connect Polar

Open **Integrations → Polar** in the admin, paste the same access token as `POLAR_ACCESS_TOKEN` in
`.env.local`, and save. The instance checks it and creates its own webhook.

## Run this sample

You need Node 24, a Polar sandbox account, and Docker for the local instance.

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-polar
npm install
cp .env.example .env.local
```

Add your sandbox access token as `POLAR_ACCESS_TOKEN` in `.env.local`, then:

```sh
npm run setup      # creates both test products and their Checkout Links, and writes their ids
npm run instance   # starts BetterRewards on this computer
```

Connect Polar in its admin, as in [step 3](#3-connect-polar). Then:

```sh
npm run dev
```

1. Open <http://localhost:3532/?via=alice>: you arrive from Alice's link.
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
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-polar
```

## Go live

Use a live access token, live ids and links, and set `POLAR_API_URL=https://api.polar.sh` in
`.env.local` (see [`.env.example`](.env.example)). Create the live products and Checkout Links in
Polar yourself (`npm run setup` only creates test ones), fill in their ids, and connect Polar in the
admin with the live access token. The snippet does not change.

## Clean up

```sh
npm run setup -- remove   # archives the test products and Checkout Links, and clears their ids
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions keep renewing in your Polar test account until you cancel them there.

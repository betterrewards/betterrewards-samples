# BetterRewards with Polar

A small Next.js app that sells one subscription through Polar and credits the partner who sent the
buyer.

## How to use

Copy this folder into a new project and run it against your own BetterRewards instance:

```sh
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-polar
```

No instance yet? Clone the main repository and this one next to each other; `npm run instance`
then starts a local one:

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
cd betterrewards-samples/nextjs-polar
```

[Run this sample](#run-this-sample) has the rest of the steps for both.

## Choose your way

| | Use it when | Code you add |
| --- | --- | --- |
| [Way 1: Checkout from your server](#way-1-checkout-from-your-server) | You create the checkout through Polar’s API | The snippet, and one metadata field |
| [Way 2: Checkout Link](#way-2-checkout-link) | You link to a Polar Checkout Link | Only the snippet |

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

Connect Polar to the instance: open **Integrations → Polar** in the admin, paste the same access
token as `POLAR_ACCESS_TOKEN` in `.env.local`, and save. The instance checks it and creates its
own webhook.

## Way 1: Checkout from your server

Copy [`app/checkout/route.ts`](app/checkout/route.ts):

```ts
import { cookies } from "next/headers";

export async function POST() {
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const response = await fetch(`${process.env.POLAR_API_URL}/v1/checkouts/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.POLAR_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      products: [process.env.POLAR_PRODUCT_ID],
      success_url: `${process.env.SITE_URL}/success`,
      // Polar copies this to the order and the subscription, so renewals are credited too.
      metadata: clickId ? { betterrewards_referral: clickId } : {},
    }),
  });
  if (!response.ok) throw new Error(`Polar: ${response.status} ${await response.text()}`);

  const checkout: { url: string } = await response.json();
  return Response.redirect(checkout.url, 303);
}
```

**What happens to the referral:** the route reads the click id from the cookie and sends it as
`metadata`. Polar includes it when it reports the payment to your instance, and the instance credits the
partner. Without a referral the checkout opens as usual.

## Way 2: Checkout Link

Put a Polar Checkout Link on your page. The [snippet](#set-up) is all the code you need.

```tsx
<a href={checkoutLink}>Checkout Link</a>
```

**What happens to the referral:** the snippet adds the click id to the link when someone clicks it.
The rest is the same as in way 1.

## Run this sample

You need Node 24, a Polar sandbox account, and Docker for the local instance.

```sh
npm install
cp .env.example .env.local
```

Add your sandbox access token as `POLAR_ACCESS_TOKEN` in `.env.local`, then:

```sh
npm run setup   # creates the $20/month test product and Checkout Link, and writes their ids
npm run instance
```

With the instance running, connect Polar in the admin as described in [Set up](#set-up), then:

```sh
npm run dev
```

The local instance seeds a program with two partners, `alice` and `bob`, at 20% commission. It
prints its address and an inbox: sign in as `owner@example.test`, and the sign-in link arrives in
that inbox. **The local instance is publicly reachable through a Cloudflare tunnel while it
runs.**

Open <http://localhost:3532/?via=alice>, buy with the test card `4242 4242 4242 4242` (any future
date, any CVC), and find Alice’s commission under **Commissions**: it shows $4.00 (20% of $20).

**With your own instance:** set `BR_INSTANCE_URL` in `.env.local` to it, skip `npm run instance`, and
use one of its partner codes instead of `alice`.

## Go live

Use live keys, ids and links, and set `POLAR_API_URL=https://api.polar.sh` in `.env.local` (see
[`.env.example`](.env.example)). Create the live product and Checkout Link in Polar yourself
(`npm run setup` only creates test ones and refuses live keys), fill in their ids, and connect
Polar in the admin with the live access token so the instance creates its own webhook. The snippet
does not change.

## Clean up

```sh
npm run setup -- remove   # archives the test product and Checkout Link, and clears their ids
npm run instance:stop     # stops the local instance, and deletes its data and its webhooks
```

Test subscriptions keep renewing in your Polar test account until you cancel them there.

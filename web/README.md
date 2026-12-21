# BR Sample (Web)

A minimal Next.js app that sells one subscription through the five web payment
providers BetterRewards supports, and credits the partner who sent the buyer:
**Stripe, Paddle, Polar, Creem and Dodo Payments**. Copy the part for your
provider; each one stands on its own.

## The integration

1. **Add the snippet** to the root layout. It records a visit to `?via=<code>`
   and stores the click id in the `betterrewards_referral` cookie.
   ([`components/better-rewards.tsx`](components/better-rewards.tsx); the banner
   there is optional.)
2. **Pass the click id to the checkout** as metadata named
   `betterrewards_referral`. The instance learns the rest from the provider's
   webhook.

| Provider | Checkout created by this app | Hosted link or button (no code) |
| --- | --- | --- |
| Stripe | [`metadata`](app/api/checkout/stripe/route.ts) | Payment Link |
| Paddle | [`customData`](components/paddle-checkout.tsx) in `Paddle.Checkout.open` | `paddle_button` |
| Polar | [`metadata`](app/api/checkout/polar/route.ts) | Checkout Link |
| Creem | [`metadata`](app/api/checkout/creem/route.ts) | Payment link |
| Dodo Payments | [`metadata`](app/api/checkout/dodo/route.ts) | Payment link |

If you only use the last column, step 1 is all you need: the snippet adds the
click id to those links when they are clicked.

**Partner discounts.** When a program gives customers a discount, the Stripe
route also applies the partner's promotion code. The instance keeps these codes
in one provider, the first one connected (Stripe comes first), so the other
routes here do not apply them.

## Run it

You need Node 24, Docker, the main
[betterrewards](https://github.com/betterrewards/betterrewards) repository
checked out next to this one, and a test-mode account at any of the providers.

```sh
npm install
cp .env.example .env.local     # add the test keys you have; the rest can stay empty
npm run products               # creates a $20/month test product per provider
./scripts/local-instance.sh    # a BetterRewards instance on http://localhost:3520
npm run dev                    # this app on http://localhost:3530
```

Then:

1. Open the instance address the script prints and sign in as
   `owner@example.test`; the sign-in link arrives in the inbox it also prints.
2. Under **Integrations**, open Paddle, Polar, Creem or Dodo Payments, paste the
   same key and save. The instance checks it and creates its own webhook. Stripe
   is already connected.
3. Open <http://localhost:3530/?via=alice>, buy with a test card, and find
   Alice's 20% under **Commissions**.

| Provider | Test card | Notes |
| --- | --- | --- |
| Stripe, Polar | `4242 4242 4242 4242` | any future date, any CVC |
| Paddle | `4242 4242 4242 4242` | CVV `100`. Set a default payment link once under Checkout → Checkout settings |
| Creem | `4111 1111 1111 1111` | any future date, any CVV |
| Dodo Payments | `4242 4242 4242 4242` | `06/32`, CVV `123` |

Already have an instance? Set `BR_INSTANCE_URL` to it and skip the script.

### What the script does

`local-instance.sh` runs the main repository's `docker-compose.yml` on ports
3520–3523 and adds a program with two partners, `alice` and `bob`. The providers
deliver webhooks from the internet, so it also opens a Cloudflare quick tunnel:
**the local instance is publicly reachable while it runs**. For Stripe alone no
tunnel is needed (`BR_TUNNEL_URL=none`); its events come through the Stripe CLI.

The tunnel's address changes when the tunnel is recreated. The script then
removes the old webhooks and asks you to save each key again.

### Clean up

```sh
./scripts/local-instance.sh down   # stops it, deletes its data and its webhooks
npm run products -- remove         # archives the test products
```

Test subscriptions stay in the providers' test accounts and keep renewing there
until you cancel them.

## Tests

```sh
npx playwright install chromium    # once
npm run e2e
```

With the instance running and all five keys set, this connects the providers in
the admin and then buys with test cards: both ways through each provider, plus
once with a partner's Stripe discount. Each purchase must end as a commission in
the instance's ledger, reported by the provider's own webhook.

The checkout pages belong to the providers. If one changes its form or shows a
"are you human" check (Stripe sometimes does), that purchase fails even though
the integration is fine; `e2e/pay.ts` has the form steps.

## Going live

Use live keys, ids and links, and set `POLAR_API_URL`, `CREEM_API_URL` and
`DODO_API_URL` to the live addresses in `.env.example`. Paddle and Stripe switch
with their keys.

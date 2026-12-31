# Contributing

Every folder named `<framework>-<payment provider>` is one sample. Someone who sells with that
provider opens one folder and finds everything there.

```
nextjs-stripe/  nextjs-paddle/  nextjs-polar/  nextjs-creem/  nextjs-dodo-payments/
nextjs-waffo-pancake/
expo-app-store/  expo-google-play/  expo-revenuecat/
scripts/        instance.sh starts a BetterRewards instance on this computer, for all samples
tests/web/      buys through the web samples
tests/mobile/   tests the mobile samples, and the Expo SDK itself with its own app in sdk-app/
```

## Rules

1. **A sample stands on its own.** It imports nothing from outside its folder and mentions no other
   provider. Copying the folder is enough to start from it. The only thing it borrows is
   `npm run instance`, which runs `../scripts/instance.sh`.
2. **Both kinds of sale.** Every sample sells a subscription and a one-time payment in the same code,
   so a reader sees what differs.
3. **One file per way.** Each way to sell has its own section in the README and its own small file
   or element in the app, so a reader can take one and ignore the other.
4. **The integration is easy to see.** The lines a reader copies carry a short comment that says
   why they are there. Everything that only helps to follow the sample (status line, styles) is in
   separate files.
5. **Repeat, do not share.** The web samples have the same files for everything that is not about
   the provider. `node scripts/check-copies.mjs` fails when those copies differ.
6. **Test mode only.** No keys in the repository; scripts refuse live keys.
7. **Tests stay in `tests/`.** Test ids in a sample are fine, test code is not.

## A web sample

```
nextjs-<provider>/
  README.md
  .env.example           this provider's settings, BR_INSTANCE_URL, SITE_URL
  app/layout.tsx         the tracking snippet
  app/page.tsx           one section per way, each with "Subscribe" and "Buy once"
  app/checkout/route.ts  way 1: the checkout created on the server (Paddle: app/buy.tsx instead)
  app/success/page.tsx
  app/referral-status.tsx  only for following along: which referral the snippet stored
  app/globals.css
  app/product-link.tsx   Waffo Pancake only, way 2: the link with the partner's discount code
  lib/partner-discount.ts  Stripe only: the partner's promotion code
  scripts/setup.mjs      `npm run setup` creates the two test products, `npm run setup -- remove` archives them
  package.json  package-lock.json  tsconfig.json  next.config.ts  .gitignore
```

Copies that must stay identical: `app/success/page.tsx`, `app/referral-status.tsx`,
`app/globals.css`, `tsconfig.json`, `next.config.ts`, `.gitignore`.

| Sample | Address |
| --- | --- |
| `nextjs-stripe` | <http://localhost:3530> |
| `nextjs-paddle` | <http://localhost:3531> |
| `nextjs-polar` | <http://localhost:3532> |
| `nextjs-creem` | <http://localhost:3533> |
| `nextjs-dodo-payments` | <http://localhost:3534> |
| `nextjs-waffo-pancake` | <http://localhost:3535> |

## A mobile sample

```
expo-revenuecat/
  README.md
  .env.example
  app.config.ts            the BetterRewards config plugin
  app/_layout.tsx          the provider, for both ways
  app/index.tsx            "Do your users sign in?"
  app/without-account.tsx  way 1
  app/with-account.tsx     way 2
  lib/revenuecat.ts        Purchases.configure, logIn and buying a product
  lib/session.tsx          stands in for the reader's own login
  components/partner-code.tsx  the code field
  components/products.tsx  buttons, and for the two stores the prices
  components/start-over.tsx, ui.tsx  only for the sample: forget everything, styles
```

`expo-app-store/` (iOS only) and `expo-google-play/` (Android only) have the same files, with
`lib/app-store.tsx` and `lib/google-play.tsx` for the store: loading the products, buying them, and
reporting and finishing the purchase. The two stay as alike as their stores allow; the files that
must be identical are in `scripts/check-copies.mjs`, with those of the web samples.

## Every README, in this order

A reader should know what to do from the first screen, and find the details below it.

1. What the sample does, in two sentences: which provider, and that it covers both kinds of sale.
2. **What you need to do**: two or three numbered steps that link to their sections, and one line that
   draws how the referral travels.
3. **What do you sell?**: a table with a subscription next to a one-time payment. Only what differs,
   and what the partner earns.
4. Mobile only, **Do your users sign in?**: a table that lets the reader pick.
5. The steps, one section each, with the code to copy (the same lines as in the app, with a link to the
   file).
6. **Run this sample**: the clones, commands, test card, and where the commission shows up. The
   command that copies only this folder comes last.
7. **Go live**.
8. **Clean up**.

Write for someone who has never seen this repository. Every command and every claim must be true
for that folder alone.

## Adding a sample

1. Copy the closest folder and name it `<framework>-<payment provider>`. A web sample takes the next
   free port.
2. Write its README in the order above.
3. Add it to the table in [README.md](README.md), to `tests/web/providers.ts` and
   `pay.ts` (or the mobile flows), and to `scripts/check-copies.mjs`.

## Tests

- `tests/web`: Playwright buys a subscription and a one-time payment, both ways, in every web sample and
  checks the commission.
- `tests/mobile`: builds an app, installs it on a simulator or emulator, runs its Maestro flows and
  checks the database. `run-ios.sh app-store`, `run-android.sh google-play` and `revenuecat` with
  either script test the samples (the two stores up to the purchase itself); `sdk` tests
  `@betterrewards/expo` itself with the app in `tests/mobile/sdk-app` (offline, install referrer,
  short links, purchase values).

# Contributing

Every folder named `<framework>-<payment provider>` is one sample. Someone who sells with that
provider opens one folder and finds everything there.

```
nextjs-stripe/  nextjs-paddle/  nextjs-polar/  nextjs-creem/  nextjs-dodo-payments/
expo-app-store/  expo-google-play/  expo-revenuecat/
scripts/        instance.sh starts a BetterRewards instance on this computer, for all samples
tests/web/      buys through the web samples
tests/mobile/   tests the mobile samples, and the Expo SDK itself with its own app in sdk-app/
```

## Rules

1. **A sample stands on its own.** It imports nothing from outside its folder and mentions no other
   provider. Copying the folder is enough to start from it. The only thing it borrows is
   `npm run instance`, which runs `../scripts/instance.sh`.
2. **One file per way.** Each way to sell has its own section in the README and its own small file
   or element in the app, so a reader can take one and ignore the other.
3. **The integration is easy to see.** The lines a reader copies carry a short comment that says
   why they are there. Everything that only helps to follow the sample (status line, styles) is in
   separate files.
4. **Repeat, do not share.** The web samples have the same files for everything that is not about
   the provider. `node scripts/check-copies.mjs` fails when those copies differ.
5. **Test mode only.** No keys in the repository; scripts refuse live keys.
6. **Tests stay in `tests/`.** Test ids in a sample are fine, test code is not.

## A web sample

```
nextjs-<provider>/
  README.md
  .env.example           this provider's settings, BR_INSTANCE_URL, SITE_URL
  app/layout.tsx         the tracking snippet
  app/page.tsx           one product, one section per way
  app/checkout/route.ts  way 1: the checkout created on the server (Paddle: app/buy.tsx instead)
  app/success/page.tsx
  app/referral-status.tsx  only for following along: which referral the snippet stored
  app/globals.css
  lib/partner-discount.ts  Stripe only: the partner's promotion code
  scripts/setup.mjs      `npm run setup` creates the test product, `npm run setup -- remove` archives it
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
  lib/revenuecat.ts        Purchases.configure and buying the product
  components/ui.tsx        only styles
```

`expo-app-store/` (iOS only) and `expo-google-play/` (Android only) have the same files, with
`lib/app-store.tsx` and `lib/google-play.tsx` for the store: loading the product, buying it, and
reporting and finishing the purchase. The two stay as alike as their stores allow; the files that
must be identical are in `scripts/check-copies.mjs`, with those of the web samples.

## Every README, in this order

1. What the folder is, in one or two sentences.
2. **How to use**: the command that copies only this folder, and the two clones for a local
   instance.
3. **Choose your way**: a table that lets the reader pick, with what each way needs and what it
   credits. It links to the sections below.
4. **Set up**: what both ways need, once.
5. One section per way, named like in the table: the code to copy (the same lines as in the app,
   with a link to the file) and what happens to the referral. The two stores add **Report the
   purchase** and **Partner discounts** after them.
6. **Run this sample**: commands, test card, and where the commission shows up.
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

- `tests/web`: Playwright buys both ways in every web sample and checks the commission.
- `tests/mobile`: builds an app, installs it on a simulator or emulator, runs its Maestro flows and
  checks the database. `run-ios.sh app-store`, `run-android.sh google-play` and `revenuecat` with
  either script test the samples (the two stores up to the purchase itself); `sdk` tests
  `@betterrewards/expo` itself with the app in `tests/mobile/sdk-app` (offline, install referrer,
  short links, purchase values).

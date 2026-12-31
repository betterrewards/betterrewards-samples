# Web tests

Playwright buys a subscription and a one-time payment, both ways, in every web sample ([`nextjs-stripe/`](../../nextjs-stripe),
[`nextjs-paddle/`](../../nextjs-paddle), [`nextjs-polar/`](../../nextjs-polar), [`nextjs-creem/`](../../nextjs-creem),
[`nextjs-dodo-payments/`](../../nextjs-dodo-payments), [`nextjs-waffo-pancake/`](../../nextjs-waffo-pancake)) with test cards, and checks that each purchase ends as a
commission in the local instance.

Needs the local instance running (`npm run instance` in a sample folder, or
[`scripts/instance.sh`](../../scripts/instance.sh)) and the keys and ids in each
sample's `.env.local` (the environment wins). A sample without its settings is skipped, with the
missing settings as the reason.

```sh
npm install
npx playwright install chromium   # once
npm test
```

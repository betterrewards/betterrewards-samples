# Web tests

Playwright buys both ways in every web sample ([`nextjs-stripe/`](../../../nextjs-stripe),
[`nextjs-paddle/`](../../../nextjs-paddle), [`nextjs-polar/`](../../../nextjs-polar), [`nextjs-creem/`](../../../nextjs-creem),
[`nextjs-dodo-payments/`](../../../nextjs-dodo-payments)) with test cards, and checks that each purchase ends as a
commission in the local instance.

Needs the local instance running (`npm run instance` in a sample folder, or
[`local-instance/instance.sh`](../../local-instance/instance.sh)) and the keys and ids in each
sample's `.env.local` (the environment wins). A sample without its settings is skipped, with the
missing settings as the reason.

```sh
npm install
npx playwright install chromium   # once
npm test
```

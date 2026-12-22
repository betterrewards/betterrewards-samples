# BetterRewards samples

Small apps that sell a subscription and credit the partner who sent the buyer, one for each payment
provider [BetterRewards](https://github.com/betterrewards/betterrewards) works with.

## Samples

| Sample | Payments | App | Shows |
| --- | --- | --- | --- |
| [`nextjs-stripe`](nextjs-stripe) | Stripe | Web, Next.js | Checkout Session from your server · Payment Link, no code |
| [`nextjs-paddle`](nextjs-paddle) | Paddle Billing | Web, Next.js | `Paddle.Checkout.open` · `paddle_button`, no code |
| [`nextjs-polar`](nextjs-polar) | Polar | Web, Next.js | Checkout from your server · Checkout Link, no code |
| [`nextjs-creem`](nextjs-creem) | Creem | Web, Next.js | Checkout from your server · payment link, no code |
| [`nextjs-dodo-payments`](nextjs-dodo-payments) | Dodo Payments | Web, Next.js | Checkout from your server · payment link, no code |
| [`expo-app-store`](expo-app-store) | App Store (StoreKit 2) | iOS, Expo | Without an account · with an account |
| [`expo-google-play`](expo-google-play) | Google Play Billing | Android, Expo | Without an account · with an account |
| [`expo-revenuecat`](expo-revenuecat) | RevenueCat | iOS and Android, Expo | Without an account · with an account |

## Quick start

Each folder is a complete app with its own README. Copy the one you need:

```sh
# Web
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-stripe

# Mobile
npx degit betterrewards/betterrewards-samples/expo-revenuecat my-app
```

Then follow its README. A sample needs a BetterRewards instance: your own, or a local one it starts
for you when you clone this whole repository next to the main one.

## Resources

- [BetterRewards](https://github.com/betterrewards/betterrewards)
- [Guides: setup, partners, payouts, the admin API](https://github.com/betterrewards/betterrewards/tree/main/docs/guides)

## Contributing

Found a problem, or missing a provider?
[Open an issue](https://github.com/betterrewards/betterrewards-samples/issues) or send a pull
request. [CONTRIBUTING.md](CONTRIBUTING.md) explains the layout and how to add a sample. [`tests/`](tests) buys
through the samples.

## License

[MIT](LICENSE)

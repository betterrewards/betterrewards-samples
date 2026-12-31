# BetterRewards samples

Pay partners a commission when someone they sent you buys. Each sample is a small app that shows how
with one payment provider, for **subscriptions** and for **one-time payments**.

## How it works

```
partner's link   →   your site or app   →   the payment          →   BetterRewards
or code              keeps who sent         carries that along       credits the partner
                     the buyer
```

You add the first two; the provider tells your
[BetterRewards](https://github.com/betterrewards/betterrewards) instance about the payment. In a store
app you report it with one more call.

## Pick your payment provider

**Website** (Next.js)

| You sell with | Sample | What you add |
| --- | --- | --- |
| Stripe | [`nextjs-stripe`](nextjs-stripe) | A script tag, and one field on the checkout |
| Paddle Billing | [`nextjs-paddle`](nextjs-paddle) | The same |
| Polar | [`nextjs-polar`](nextjs-polar) | The same |
| Creem | [`nextjs-creem`](nextjs-creem) | The same |
| Dodo Payments | [`nextjs-dodo-payments`](nextjs-dodo-payments) | The same |
| Waffo Pancake | [`nextjs-waffo-pancake`](nextjs-waffo-pancake) | The same |

With a payment link or Paddle's button, the script tag is all. Waffo Pancake's product links credit a
partner through their discount code instead.

**Mobile app** (Expo)

| You sell with | Sample | What you add |
| --- | --- | --- |
| RevenueCat | [`expo-revenuecat`](expo-revenuecat) (iOS, Android) | The SDK, and a field for the partner's code |
| App Store, directly | [`expo-app-store`](expo-app-store) (iOS) | The same, the referral on the purchase, and a report |
| Google Play, directly | [`expo-google-play`](expo-google-play) (Android) | The same as for the App Store |

## Subscription or one-time payment?

Every sample sells both, side by side, and its README starts with what differs. It is little:

| | What changes for a one-time payment |
| --- | --- |
| Stripe | A one-time price, and `mode: "payment"` |
| Paddle, Polar, Creem, Dodo Payments, Waffo Pancake | Only the price or product id |
| RevenueCat | The product category when you load the product |
| App Store | `type: "in-app"` when you load and buy the product |
| Google Play | The same, and `purchaseKind: "one_time"` in the report |

The partner earns once, on that payment. With a subscription they also earn on renewals, for as long as
your program says.

## Get a sample

Clone this repository next to the main one, and a sample can start a BetterRewards instance on your
computer:

```sh
git clone https://github.com/betterrewards/betterrewards.git
git clone https://github.com/betterrewards/betterrewards-samples.git
```

Or copy only the folder you need, and use your own instance:

```sh
# Web
npx create-next-app@latest my-app --example https://github.com/betterrewards/betterrewards-samples/tree/main/nextjs-stripe

# Mobile
npx degit betterrewards/betterrewards-samples/expo-revenuecat my-app
```

Then follow the folder's README.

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

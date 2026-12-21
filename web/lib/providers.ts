/**
 * What the page needs to know about each payment provider: which settings it needs, and its
 * hosted checkout link. A provider whose settings are missing is shown as not set up.
 */
export type Provider = {
  id: "stripe" | "paddle" | "polar" | "creem" | "dodo";
  name: string;
  /** Settings missing for the checkout this app opens itself. */
  missing: string[];
  /** The provider's hosted link. Paddle has none: it uses a `paddle_button` instead. */
  link: { label: string; url: string | undefined };
};

const missing = (...names: string[]) => names.filter((name) => !process.env[name]);

export function getProviders(): Provider[] {
  const env = process.env;
  return [
    {
      id: "stripe",
      name: "Stripe",
      missing: missing("STRIPE_SECRET_KEY", "STRIPE_PRICE_ID"),
      link: { label: "Payment Link", url: env.STRIPE_PAYMENT_LINK },
    },
    {
      id: "paddle",
      name: "Paddle",
      missing: missing("PADDLE_CLIENT_TOKEN", "PADDLE_PRICE_ID"),
      link: { label: "paddle_button", url: undefined },
    },
    {
      id: "polar",
      name: "Polar",
      missing: missing("POLAR_ACCESS_TOKEN", "POLAR_PRODUCT_ID"),
      link: { label: "Checkout Link", url: env.POLAR_CHECKOUT_LINK },
    },
    {
      id: "creem",
      name: "Creem",
      missing: missing("CREEM_API_KEY", "CREEM_PRODUCT_ID"),
      link: { label: "Payment link", url: env.CREEM_PAYMENT_LINK },
    },
    {
      id: "dodo",
      name: "Dodo Payments",
      missing: missing("DODO_API_KEY", "DODO_PRODUCT_ID"),
      link: { label: "Payment link", url: env.DODO_PAYMENT_LINK },
    },
  ];
}

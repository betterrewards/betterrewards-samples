// Creates a "BR Sample Pro" test product ($20 per month) and a hosted checkout link in every
// provider that has a key in .env.local, and writes their ids and links back to it.
//
//   npm run products             create (a provider whose ids are already set is skipped)
//   npm run products -- remove   archive them again and clear the ids
//
// Test-mode keys only: it refuses a live key.
import { readFileSync, writeFileSync } from "node:fs";

const ENV_FILE = new URL("../.env.local", import.meta.url);
const NAME = "BR Sample Pro";
const PRICE = 2000; // cents, per month
const TAG = { created_by: "brn_sample_web" };
const env = process.env;
const SUCCESS_URL = `${env.SITE_URL || "http://localhost:3530"}/success`;

async function call(url, { method = "POST", headers, body } = {}) {
  const form = body instanceof URLSearchParams;
  const response = await fetch(url, {
    method,
    headers: { ...(body && !form ? { "content-type": "application/json" } : {}), ...headers },
    body: form ? body : body && JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok)
    throw new Error(`${method} ${new URL(url).pathname}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const bearer = (key) => ({ Authorization: `Bearer ${key}` });
const stripe = (path, body) =>
  call(`https://api.stripe.com/v1/${path}`, {
    headers: bearer(env.STRIPE_SECRET_KEY),
    body: new URLSearchParams(body),
  });
const paddle = (path, method, body) =>
  call(`https://sandbox-api.paddle.com/${path}`, {
    method,
    headers: bearer(env.PADDLE_API_KEY),
    body,
  });
const polar = (path, method, body) =>
  call(`https://sandbox-api.polar.sh/v1/${path}`, {
    method,
    headers: bearer(env.POLAR_ACCESS_TOKEN),
    body,
  });
const creem = (path, method, body) =>
  call(`https://test-api.creem.io/v1/${path}`, {
    method,
    headers: { "x-api-key": env.CREEM_API_KEY },
    body,
  });
const dodo = (path, method, body) =>
  call(`https://test.dodopayments.com/${path}`, {
    method,
    headers: bearer(env.DODO_API_KEY),
    body,
  });

const providers = [
  {
    name: "Stripe",
    key: "STRIPE_SECRET_KEY",
    test: /^(sk|rk)_test_/,
    ids: ["STRIPE_PRICE_ID", "STRIPE_PAYMENT_LINK"],
    async create() {
      const price = await stripe("prices", {
        currency: "usd",
        unit_amount: PRICE,
        "recurring[interval]": "month",
        "product_data[name]": NAME,
        "metadata[created_by]": TAG.created_by,
      });
      await stripe(`products/${price.product}`, { "metadata[created_by]": TAG.created_by });
      const link = await stripe("payment_links", {
        "line_items[0][price]": price.id,
        "line_items[0][quantity]": 1,
        "after_completion[type]": "redirect",
        "after_completion[redirect][url]": SUCCESS_URL,
        "metadata[created_by]": TAG.created_by,
      });
      return { STRIPE_PRICE_ID: price.id, STRIPE_PAYMENT_LINK: link.url };
    },
    async remove() {
      const read = (path) =>
        call(`https://api.stripe.com/v1/${path}`, {
          method: "GET",
          headers: bearer(env.STRIPE_SECRET_KEY),
        });
      // The price is its product's default, so it can only go together with the product.
      const price = await read(`prices/${env.STRIPE_PRICE_ID}`);
      await stripe(`products/${price.product}`, { active: false });
      const links = await read("payment_links?active=true&limit=100");
      const link = links.data.find(({ url }) => url === env.STRIPE_PAYMENT_LINK);
      if (link) await stripe(`payment_links/${link.id}`, { active: false });
    },
  },
  {
    name: "Paddle",
    key: "PADDLE_API_KEY",
    test: /^pdl_sdbx_/,
    ids: ["PADDLE_PRICE_ID"],
    async create() {
      const { data: product } = await paddle("products", "POST", {
        name: NAME,
        tax_category: "standard",
        custom_data: TAG,
      });
      const { data: price } = await paddle("prices", "POST", {
        product_id: product.id,
        name: "Monthly",
        description: `${NAME} monthly`,
        unit_price: { amount: String(PRICE), currency_code: "USD" },
        billing_cycle: { interval: "month", frequency: 1 },
        custom_data: TAG,
      });
      return { PADDLE_PRICE_ID: price.id };
    },
    async remove() {
      const { data: price } = await paddle(`prices/${env.PADDLE_PRICE_ID}`, "PATCH", {
        status: "archived",
      });
      await paddle(`products/${price.product_id}`, "PATCH", { status: "archived" });
    },
  },
  {
    name: "Polar",
    key: "POLAR_ACCESS_TOKEN",
    // Polar tokens look the same everywhere; the sandbox API above refuses a live one.
    test: /^polar_oat_/,
    ids: ["POLAR_PRODUCT_ID", "POLAR_CHECKOUT_LINK"],
    async create() {
      const product = await polar("products/", "POST", {
        name: NAME,
        recurring_interval: "month",
        prices: [
          {
            amount_type: "fixed",
            price_amount: PRICE,
            price_currency: "usd",
            tax_behavior: "exclusive",
          },
        ],
        metadata: TAG,
      });
      const link = await polar("checkout-links/", "POST", {
        payment_processor: "stripe",
        products: [product.id],
        success_url: SUCCESS_URL,
        metadata: TAG,
      });
      return { POLAR_PRODUCT_ID: product.id, POLAR_CHECKOUT_LINK: link.url };
    },
    async remove() {
      const links = await polar(
        `checkout-links/?product_id=${env.POLAR_PRODUCT_ID}&limit=100`,
        "GET",
      );
      for (const link of links.items) await polar(`checkout-links/${link.id}`, "DELETE");
      await polar(`products/${env.POLAR_PRODUCT_ID}`, "PATCH", { is_archived: true });
    },
  },
  {
    name: "Creem",
    key: "CREEM_API_KEY",
    test: /^creem_test_/,
    ids: ["CREEM_PRODUCT_ID", "CREEM_PAYMENT_LINK"],
    async create() {
      const product = await creem("products", "POST", {
        name: NAME,
        description: "Test product of the BetterRewards web sample",
        price: PRICE,
        currency: "USD",
        billing_type: "recurring",
        billing_period: "every-month",
        tax_mode: "exclusive",
        tax_category: "saas",
      });
      // Creem refuses a localhost return page here, so its payment link ends on Creem's own page.
      return {
        CREEM_PRODUCT_ID: product.id,
        CREEM_PAYMENT_LINK: `https://creem.io/test/payment/${product.id}`,
      };
    },
    async remove() {
      await creem(`products/${env.CREEM_PRODUCT_ID}`, "PATCH", { status: "archived" });
    },
  },
  {
    name: "Dodo Payments",
    key: "DODO_API_KEY",
    test: /^dodo_test_/,
    ids: ["DODO_PRODUCT_ID", "DODO_PAYMENT_LINK"],
    async create() {
      const { product_id: id } = await dodo("products", "POST", {
        name: NAME,
        tax_category: "saas",
        price: {
          type: "recurring_price",
          currency: "USD",
          price: PRICE,
          discount: 0,
          discount_bps: 0,
          purchasing_power_parity: false,
          payment_frequency_count: 1,
          payment_frequency_interval: "Month",
          subscription_period_count: 10,
          subscription_period_interval: "Year",
        },
        metadata: TAG,
      });
      const link = new URL(`https://test.checkout.dodopayments.com/buy/${id}`);
      link.searchParams.set("quantity", "1");
      link.searchParams.set("redirect_url", SUCCESS_URL);
      return { DODO_PRODUCT_ID: id, DODO_PAYMENT_LINK: link.toString() };
    },
    async remove() {
      await dodo(`products/${env.DODO_PRODUCT_ID}`, "DELETE");
    },
  },
];

/** Sets variables in .env.local, keeping its other lines. */
function save(values) {
  let text = readFileSync(ENV_FILE, "utf8");
  for (const [name, value] of Object.entries(values)) {
    const line = new RegExp(`^${name}=.*$`, "m");
    text = line.test(text)
      ? text.replace(line, () => `${name}=${value}`)
      : `${text.trimEnd()}\n${name}=${value}\n`;
  }
  writeFileSync(ENV_FILE, text);
}

try {
  readFileSync(ENV_FILE);
} catch {
  console.error("No .env.local. Start with: cp .env.example .env.local");
  process.exit(1);
}

const remove = process.argv[2] === "remove";
for (const provider of providers) {
  const key = env[provider.key];
  const hasIds = Boolean(env[provider.ids[0]]);
  if (!key) {
    console.log(`${provider.name}: skipped, ${provider.key} is not set`);
  } else if (!provider.test.test(key)) {
    console.error(`${provider.name}: skipped, ${provider.key} is not a test-mode key`);
    process.exitCode = 1;
  } else if (remove !== hasIds) {
    console.log(`${provider.name}: ${remove ? "nothing to remove" : "already set up"}`);
  } else {
    try {
      const values = remove
        ? (await provider.remove(), Object.fromEntries(provider.ids.map((id) => [id, ""])))
        : await provider.create();
      save(values);
      console.log(`${provider.name}: ${remove ? "removed" : "created"}`);
    } catch (error) {
      console.error(`${provider.name}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

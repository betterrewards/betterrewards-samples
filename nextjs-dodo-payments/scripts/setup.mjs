// Creates two test products, "BR Sample Pro" ($20 a month) and "BR Sample Pro Lifetime" ($50 once),
// and writes their ids and links back to .env.local.
//
//   npm run setup             create (skips a product whose id is already set)
//   npm run setup -- remove   archive them again and clear the ids
//
// Test-mode keys only: it refuses a live key.
import { readFileSync, writeFileSync } from "node:fs";

const ENV_FILE = new URL("../.env.local", import.meta.url);
// Prices are in cents. `id` and `link` are where .env.local keeps the result.
const PRODUCTS = [
  {
    name: "BR Sample Pro",
    price: 2000,
    monthly: true,
    id: "DODO_PRODUCT_ID",
    link: "DODO_PAYMENT_LINK",
  },
  {
    name: "BR Sample Pro Lifetime",
    price: 5000,
    monthly: false,
    id: "DODO_ONE_TIME_PRODUCT_ID",
    link: "DODO_ONE_TIME_PAYMENT_LINK",
  },
];
const TAG = { created_by: "brn_sample_web" };
const env = process.env;
const SUCCESS_URL = `${env.SITE_URL || "http://localhost:3534"}/success`;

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
const dodo = (path, method, body) =>
  call(`https://test.dodopayments.com/${path}`, {
    method,
    headers: bearer(env.DODO_API_KEY),
    body,
  });

async function create({ name, price: amount, monthly }) {
  const { product_id: id } = await dodo("products", "POST", {
    name,
    tax_category: "saas",
    price: {
      type: monthly ? "recurring_price" : "one_time_price",
      currency: "USD",
      price: amount,
      discount: 0,
      discount_bps: 0,
      purchasing_power_parity: false,
      ...(monthly
        ? {
            payment_frequency_count: 1,
            payment_frequency_interval: "Month",
            subscription_period_count: 10,
            subscription_period_interval: "Year",
          }
        : {}),
    },
    metadata: TAG,
  });
  const link = new URL(`https://test.checkout.dodopayments.com/buy/${id}`);
  link.searchParams.set("quantity", "1");
  link.searchParams.set("redirect_url", SUCCESS_URL);
  return { id, link: link.toString() };
}

async function remove(id) {
  await dodo(`products/${id}`, "DELETE");
}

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

const removeMode = process.argv[2] === "remove";
const key = env.DODO_API_KEY;
if (!key) {
  console.log("Dodo Payments: skipped, DODO_API_KEY is not set");
} else if (!/^dodo_test_/.test(key)) {
  console.error("Dodo Payments: skipped, DODO_API_KEY is not a test-mode key");
  process.exitCode = 1;
} else {
  for (const product of PRODUCTS) {
    const label = `Dodo Payments, ${product.name}`;
    if (removeMode !== Boolean(env[product.id])) {
      console.log(`${label}: ${removeMode ? "nothing to remove" : "already set up"}`);
      continue;
    }
    try {
      const result = removeMode ? (await remove(env[product.id]), { id: "", link: "" }) : await create(product);
      save({ [product.id]: result.id, [product.link]: result.link });
      console.log(`${label}: ${removeMode ? "removed" : "created"}`);
    } catch (error) {
      console.error(`${label}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

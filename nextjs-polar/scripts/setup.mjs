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
    id: "POLAR_PRODUCT_ID",
    link: "POLAR_CHECKOUT_LINK",
  },
  {
    name: "BR Sample Pro Lifetime",
    price: 5000,
    monthly: false,
    id: "POLAR_ONE_TIME_PRODUCT_ID",
    link: "POLAR_ONE_TIME_CHECKOUT_LINK",
  },
];
const TAG = { created_by: "brn_sample_web" };
const env = process.env;
const SUCCESS_URL = `${env.SITE_URL || "http://localhost:3532"}/success`;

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
const polar = (path, method, body) =>
  call(`https://sandbox-api.polar.sh/v1/${path}`, {
    method,
    headers: bearer(env.POLAR_ACCESS_TOKEN),
    body,
  });

async function create({ name, price: amount, monthly }) {
  const product = await polar("products/", "POST", {
    name,
    // Without an interval it is a one-time product.
    recurring_interval: monthly ? "month" : null,
    prices: [
      {
        amount_type: "fixed",
        price_amount: amount,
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
  return { id: product.id, link: link.url };
}

async function remove(id) {
  const links = await polar(`checkout-links/?product_id=${id}&limit=100`, "GET");
  for (const link of links.items) await polar(`checkout-links/${link.id}`, "DELETE");
  await polar(`products/${id}`, "PATCH", { is_archived: true });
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
const key = env.POLAR_ACCESS_TOKEN;
// Polar tokens look the same everywhere; the sandbox API above refuses a live one.
if (!key) {
  console.log("Polar: skipped, POLAR_ACCESS_TOKEN is not set");
} else if (!/^polar_oat_/.test(key)) {
  console.error("Polar: skipped, POLAR_ACCESS_TOKEN is not a test-mode key");
  process.exitCode = 1;
} else {
  for (const product of PRODUCTS) {
    const label = `Polar, ${product.name}`;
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

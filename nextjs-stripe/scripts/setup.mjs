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
    id: "STRIPE_PRICE_ID",
    link: "STRIPE_PAYMENT_LINK",
  },
  {
    name: "BR Sample Pro Lifetime",
    price: 5000,
    monthly: false,
    id: "STRIPE_ONE_TIME_PRICE_ID",
    link: "STRIPE_ONE_TIME_PAYMENT_LINK",
  },
];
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

async function create({ name, price: amount, monthly }) {
  const price = await stripe("prices", {
    currency: "usd",
    unit_amount: amount,
    ...(monthly ? { "recurring[interval]": "month" } : {}),
    "product_data[name]": name,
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
  return { id: price.id, link: link.url };
}

async function remove(id, url) {
  const read = (path) =>
    call(`https://api.stripe.com/v1/${path}`, {
      method: "GET",
      headers: bearer(env.STRIPE_SECRET_KEY),
    });
  // The price is its product's default, so it can only go together with the product.
  const price = await read(`prices/${id}`);
  await stripe(`products/${price.product}`, { active: false });
  const links = await read("payment_links?active=true&limit=100");
  const link = links.data.find((link) => link.url === url);
  if (link) await stripe(`payment_links/${link.id}`, { active: false });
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
const key = env.STRIPE_SECRET_KEY;
if (!key) {
  console.log("Stripe: skipped, STRIPE_SECRET_KEY is not set");
} else if (!/^(sk|rk)_test_/.test(key)) {
  console.error("Stripe: skipped, STRIPE_SECRET_KEY is not a test-mode key");
  process.exitCode = 1;
} else {
  for (const product of PRODUCTS) {
    const label = `Stripe, ${product.name}`;
    if (removeMode !== Boolean(env[product.id])) {
      console.log(`${label}: ${removeMode ? "nothing to remove" : "already set up"}`);
      continue;
    }
    try {
      const result = removeMode ? (await remove(env[product.id], env[product.link]), { id: "", link: "" }) : await create(product);
      save({ [product.id]: result.id, [product.link]: result.link });
      console.log(`${label}: ${removeMode ? "removed" : "created"}`);
    } catch (error) {
      console.error(`${label}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

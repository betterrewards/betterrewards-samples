// Creates a "BR Sample Pro" test product ($20 per month) and a hosted checkout link, and writes
// their ids and link back to .env.local.
//
//   npm run setup             create (skipped if the ids are already set)
//   npm run setup -- remove   archive them again and clear the ids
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

async function create() {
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
}

async function remove() {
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
const hasIds = Boolean(env.STRIPE_PRICE_ID);
if (!key) {
  console.log("Stripe: skipped, STRIPE_SECRET_KEY is not set");
} else if (!/^(sk|rk)_test_/.test(key)) {
  console.error("Stripe: skipped, STRIPE_SECRET_KEY is not a test-mode key");
  process.exitCode = 1;
} else if (removeMode !== hasIds) {
  console.log(`Stripe: ${removeMode ? "nothing to remove" : "already set up"}`);
} else {
  try {
    const values = removeMode
      ? (await remove(), { STRIPE_PRICE_ID: "", STRIPE_PAYMENT_LINK: "" })
      : await create();
    save(values);
    console.log(`Stripe: ${removeMode ? "removed" : "created"}`);
  } catch (error) {
    console.error(`Stripe: ${error.message}`);
    process.exitCode = 1;
  }
}

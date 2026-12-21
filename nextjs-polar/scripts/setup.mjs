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

async function create() {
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
}

async function remove() {
  const links = await polar(`checkout-links/?product_id=${env.POLAR_PRODUCT_ID}&limit=100`, "GET");
  for (const link of links.items) await polar(`checkout-links/${link.id}`, "DELETE");
  await polar(`products/${env.POLAR_PRODUCT_ID}`, "PATCH", { is_archived: true });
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
const hasIds = Boolean(env.POLAR_PRODUCT_ID);
// Polar tokens look the same everywhere; the sandbox API above refuses a live one.
if (!key) {
  console.log("Polar: skipped, POLAR_ACCESS_TOKEN is not set");
} else if (!/^polar_oat_/.test(key)) {
  console.error("Polar: skipped, POLAR_ACCESS_TOKEN is not a test-mode key");
  process.exitCode = 1;
} else if (removeMode !== hasIds) {
  console.log(`Polar: ${removeMode ? "nothing to remove" : "already set up"}`);
} else {
  try {
    const values = removeMode
      ? (await remove(), { POLAR_PRODUCT_ID: "", POLAR_CHECKOUT_LINK: "" })
      : await create();
    save(values);
    console.log(`Polar: ${removeMode ? "removed" : "created"}`);
  } catch (error) {
    console.error(`Polar: ${error.message}`);
    process.exitCode = 1;
  }
}

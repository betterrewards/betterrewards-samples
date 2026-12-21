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

async function create() {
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
}

async function remove() {
  await dodo(`products/${env.DODO_PRODUCT_ID}`, "DELETE");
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
const hasIds = Boolean(env.DODO_PRODUCT_ID);
if (!key) {
  console.log("Dodo Payments: skipped, DODO_API_KEY is not set");
} else if (!/^dodo_test_/.test(key)) {
  console.error("Dodo Payments: skipped, DODO_API_KEY is not a test-mode key");
  process.exitCode = 1;
} else if (removeMode !== hasIds) {
  console.log(`Dodo Payments: ${removeMode ? "nothing to remove" : "already set up"}`);
} else {
  try {
    const values = removeMode
      ? (await remove(), { DODO_PRODUCT_ID: "", DODO_PAYMENT_LINK: "" })
      : await create();
    save(values);
    console.log(`Dodo Payments: ${removeMode ? "removed" : "created"}`);
  } catch (error) {
    console.error(`Dodo Payments: ${error.message}`);
    process.exitCode = 1;
  }
}

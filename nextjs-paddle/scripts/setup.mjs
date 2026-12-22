// Creates two test products, "BR Sample Pro" ($20 a month) and "BR Sample Pro Lifetime" ($50 once),
// and writes their price ids back to .env.local.
//
//   npm run setup             create (skips a product whose id is already set)
//   npm run setup -- remove   archive them again and clear the ids
//
// Test-mode keys only: it refuses a live key.
import { readFileSync, writeFileSync } from "node:fs";

const ENV_FILE = new URL("../.env.local", import.meta.url);
// Prices are in cents. `id` is where .env.local keeps the result.
const PRODUCTS = [
  {
    name: "BR Sample Pro",
    price: 2000,
    monthly: true,
    id: "PADDLE_PRICE_ID",
  },
  {
    name: "BR Sample Pro Lifetime",
    price: 5000,
    monthly: false,
    id: "PADDLE_ONE_TIME_PRICE_ID",
  },
];
const TAG = { created_by: "brn_sample_web" };
const env = process.env;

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
const paddle = (path, method, body) =>
  call(`https://sandbox-api.paddle.com/${path}`, {
    method,
    headers: bearer(env.PADDLE_API_KEY),
    body,
  });

async function create({ name, price: amount, monthly }) {
  const { data: product } = await paddle("products", "POST", {
    name,
    tax_category: "standard",
    custom_data: TAG,
  });
  const { data: price } = await paddle("prices", "POST", {
    product_id: product.id,
    name: monthly ? "Monthly" : "Lifetime",
    description: monthly ? `${name} monthly` : `${name}, paid once`,
    unit_price: { amount: String(amount), currency_code: "USD" },
    // Without a billing cycle it is a one-time price.
    ...(monthly ? { billing_cycle: { interval: "month", frequency: 1 } } : {}),
    custom_data: TAG,
  });
  return { id: price.id };
}

async function remove(id) {
  const { data: price } = await paddle(`prices/${id}`, "PATCH", {
    status: "archived",
  });
  await paddle(`products/${price.product_id}`, "PATCH", { status: "archived" });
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
const key = env.PADDLE_API_KEY;
if (!key) {
  console.log("Paddle: skipped, PADDLE_API_KEY is not set");
} else if (!/^pdl_sdbx_/.test(key)) {
  console.error("Paddle: skipped, PADDLE_API_KEY is not a test-mode key");
  process.exitCode = 1;
} else {
  for (const product of PRODUCTS) {
    const label = `Paddle, ${product.name}`;
    if (removeMode !== Boolean(env[product.id])) {
      console.log(`${label}: ${removeMode ? "nothing to remove" : "already set up"}`);
      continue;
    }
    try {
      const result = removeMode ? (await remove(env[product.id]), { id: "" }) : await create(product);
      save({ [product.id]: result.id });
      console.log(`${label}: ${removeMode ? "removed" : "created"}`);
    } catch (error) {
      console.error(`${label}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

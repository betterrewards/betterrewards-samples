// Creates a "BR Sample Pro" test product ($20 per month) and writes its price id back to
// .env.local.
//
//   npm run setup             create (skipped if the id is already set)
//   npm run setup -- remove   archive it again and clear the id
//
// Test-mode keys only: it refuses a live key.
import { readFileSync, writeFileSync } from "node:fs";

const ENV_FILE = new URL("../.env.local", import.meta.url);
const NAME = "BR Sample Pro";
const PRICE = 2000; // cents, per month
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

async function create() {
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
}

async function remove() {
  const { data: price } = await paddle(`prices/${env.PADDLE_PRICE_ID}`, "PATCH", {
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
const hasIds = Boolean(env.PADDLE_PRICE_ID);
if (!key) {
  console.log("Paddle: skipped, PADDLE_API_KEY is not set");
} else if (!/^pdl_sdbx_/.test(key)) {
  console.error("Paddle: skipped, PADDLE_API_KEY is not a test-mode key");
  process.exitCode = 1;
} else if (removeMode !== hasIds) {
  console.log(`Paddle: ${removeMode ? "nothing to remove" : "already set up"}`);
} else {
  try {
    const values = removeMode ? (await remove(), { PADDLE_PRICE_ID: "" }) : await create();
    save(values);
    console.log(`Paddle: ${removeMode ? "removed" : "created"}`);
  } catch (error) {
    console.error(`Paddle: ${error.message}`);
    process.exitCode = 1;
  }
}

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
    id: "CREEM_PRODUCT_ID",
    link: "CREEM_PAYMENT_LINK",
  },
  {
    name: "BR Sample Pro Lifetime",
    price: 5000,
    monthly: false,
    id: "CREEM_ONE_TIME_PRODUCT_ID",
    link: "CREEM_ONE_TIME_PAYMENT_LINK",
  },
];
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

const creem = (path, method, body) =>
  call(`https://test-api.creem.io/v1/${path}`, {
    method,
    headers: { "x-api-key": env.CREEM_API_KEY },
    body,
  });

async function create({ name, price: amount, monthly }) {
  const product = await creem("products", "POST", {
    name,
    description: "Test product of the BetterRewards sample",
    price: amount,
    currency: "USD",
    ...(monthly
      ? { billing_type: "recurring", billing_period: "every-month" }
      : { billing_type: "onetime" }),
    tax_mode: "exclusive",
    tax_category: "saas",
  });
  // Creem refuses a localhost return page here, so its payment link ends on Creem's own page.
  return { id: product.id, link: `https://creem.io/test/payment/${product.id}` };
}

async function remove(id) {
  await creem(`products/${id}`, "PATCH", { status: "archived" });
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
const key = env.CREEM_API_KEY;
if (!key) {
  console.log("Creem: skipped, CREEM_API_KEY is not set");
} else if (!/^creem_test_/.test(key)) {
  console.error("Creem: skipped, CREEM_API_KEY is not a test-mode key");
  process.exitCode = 1;
} else {
  for (const product of PRODUCTS) {
    const label = `Creem, ${product.name}`;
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

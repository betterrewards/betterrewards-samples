// Creates a "BR Sample Pro" test product ($20 per month) and writes its id and payment link
// back to .env.local.
//
//   npm run setup             create (skipped if the ids are already set)
//   npm run setup -- remove   archive it again and clear the ids
//
// Test-mode keys only: it refuses a live key.
import { readFileSync, writeFileSync } from "node:fs";

const ENV_FILE = new URL("../.env.local", import.meta.url);
const NAME = "BR Sample Pro";
const PRICE = 2000; // cents, per month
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

async function create() {
  const product = await creem("products", "POST", {
    name: NAME,
    description: "Test product of the BetterRewards sample",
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
}

async function remove() {
  await creem(`products/${env.CREEM_PRODUCT_ID}`, "PATCH", { status: "archived" });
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
const hasIds = Boolean(env.CREEM_PRODUCT_ID);
if (!key) {
  console.log("Creem: skipped, CREEM_API_KEY is not set");
} else if (!/^creem_test_/.test(key)) {
  console.error("Creem: skipped, CREEM_API_KEY is not a test-mode key");
  process.exitCode = 1;
} else if (removeMode !== hasIds) {
  console.log(`Creem: ${removeMode ? "nothing to remove" : "already set up"}`);
} else {
  try {
    const values = removeMode
      ? (await remove(), { CREEM_PRODUCT_ID: "", CREEM_PAYMENT_LINK: "" })
      : await create();
    save(values);
    console.log(`Creem: ${removeMode ? "removed" : "created"}`);
  } catch (error) {
    console.error(`Creem: ${error.message}`);
    process.exitCode = 1;
  }
}

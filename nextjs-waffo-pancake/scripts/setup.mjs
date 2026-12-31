// Creates two test products, "BR Sample Pro" ($20 a month) and "BR Sample Pro Lifetime" ($50 once),
// and writes their ids and links back to .env.local.
//
//   npm run setup             create (skips a product whose id is already set)
//   npm run setup -- remove   deactivate them again and clear the ids
//
// Test-mode keys only: it refuses a live key.
import { readFileSync, writeFileSync } from "node:fs";
import { WaffoPancake } from "@waffo/pancake-ts";

const ENV_FILE = new URL("../.env.local", import.meta.url);
// `id` and `link` are where .env.local keeps the result.
const PRODUCTS = [
  {
    name: "BR Sample Pro",
    price: "20.00",
    monthly: true,
    id: "WAFFO_PRODUCT_ID",
    link: "WAFFO_PRODUCT_LINK",
  },
  {
    name: "BR Sample Pro Lifetime",
    price: "50.00",
    monthly: false,
    id: "WAFFO_ONE_TIME_PRODUCT_ID",
    link: "WAFFO_ONE_TIME_PRODUCT_LINK",
  },
];
const env = process.env;
const SUCCESS_URL = `${env.SITE_URL || "http://localhost:3535"}/success`;

/** The key's store, or the one WAFFO_STORE_ID names. */
async function findStore(waffo) {
  const { data, errors } = await waffo.graphql.query({
    query: "{ stores(limit: 100) { id slug } apiKeys { environment } }",
  });
  if (!data?.stores) throw new Error(errors?.[0]?.message ?? "could not read your stores");
  // A key only sees keys of its own environment.
  if (!data.apiKeys?.length || data.apiKeys.some(({ environment }) => environment !== "test"))
    throw new Error("WAFFO_PRIVATE_KEY is not a test-mode key");
  const stores = data.stores.filter(({ id }) => !env.WAFFO_STORE_ID || id === env.WAFFO_STORE_ID);
  if (stores.length !== 1)
    throw new Error(`set WAFFO_STORE_ID to one of ${data.stores.map(({ id }) => id).join(", ")}`);
  return stores[0];
}

async function create(waffo, store, { name, price, monthly }) {
  const product = {
    storeId: store.id,
    name,
    prices: { USD: { amount: price, taxCategory: "saas" } },
    metadata: { created_by: "brn_sample_web" },
  };
  const { product: created } = monthly
    ? await waffo.subscriptionProducts.create({ ...product, billingPeriod: "monthly" })
    : await waffo.onetimeProducts.create(product);
  const link = new URL(`https://pancake.waffo.ai/store/${store.slug}/product/${created.id}`);
  link.searchParams.set("test", "true");
  link.searchParams.set("success_url", SUCCESS_URL);
  return { id: created.id, link: link.toString() };
}

/** Waffo Pancake has no way to delete a product. */
async function remove(waffo, { monthly }, id) {
  const products = monthly ? waffo.subscriptionProducts : waffo.onetimeProducts;
  await products.updateStatus({ id, status: "inactive" });
  return { id: "", link: "" };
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
if (!env.WAFFO_MERCHANT_ID || !env.WAFFO_PRIVATE_KEY) {
  console.log("Waffo Pancake: skipped, WAFFO_MERCHANT_ID and WAFFO_PRIVATE_KEY are not both set");
} else {
  try {
    const waffo = new WaffoPancake({
      merchantId: env.WAFFO_MERCHANT_ID,
      privateKey: env.WAFFO_PRIVATE_KEY,
    });
    const store = await findStore(waffo);
    for (const product of PRODUCTS) {
      const label = `Waffo Pancake, ${product.name}`;
      const id = env[product.id];
      if (removeMode !== Boolean(id)) {
        console.log(`${label}: ${removeMode ? "nothing to remove" : "already set up"}`);
        continue;
      }
      const result = removeMode
        ? await remove(waffo, product, id)
        : await create(waffo, store, product);
      save({ [product.id]: result.id, [product.link]: result.link });
      console.log(`${label}: ${removeMode ? "removed" : "created"}`);
    }
  } catch (error) {
    console.error(`Waffo Pancake: ${error.message}`);
    process.exitCode = 1;
  }
}

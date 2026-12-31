import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

/** The repository root (this file is in tests/web/). */
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export type Sample = {
  /** Folder name, e.g. "nextjs-dodo-payments". */
  id: string;
  folder: string;
  port: number;
  /** Key of this provider in pay.ts. */
  payId: "stripe" | "paddle" | "polar" | "creem" | "dodo" | "waffo";
  /** Settings that must be set (in the environment, or in the sample's .env.local) to test both ways. */
  required: string[];
};

export const SAMPLES: Sample[] = [
  {
    id: "stripe",
    folder: "nextjs-stripe",
    port: 3530,
    payId: "stripe",
    required: [
      "STRIPE_SECRET_KEY",
      "STRIPE_PRICE_ID",
      "STRIPE_PAYMENT_LINK",
      "STRIPE_ONE_TIME_PRICE_ID",
      "STRIPE_ONE_TIME_PAYMENT_LINK",
    ],
  },
  {
    id: "paddle",
    folder: "nextjs-paddle",
    port: 3531,
    payId: "paddle",
    required: [
      "PADDLE_CLIENT_TOKEN",
      "PADDLE_API_KEY",
      "PADDLE_PRICE_ID",
      "PADDLE_ONE_TIME_PRICE_ID",
    ],
  },
  {
    id: "polar",
    folder: "nextjs-polar",
    port: 3532,
    payId: "polar",
    required: [
      "POLAR_ACCESS_TOKEN",
      "POLAR_PRODUCT_ID",
      "POLAR_CHECKOUT_LINK",
      "POLAR_ONE_TIME_PRODUCT_ID",
      "POLAR_ONE_TIME_CHECKOUT_LINK",
    ],
  },
  {
    id: "creem",
    folder: "nextjs-creem",
    port: 3533,
    payId: "creem",
    required: [
      "CREEM_API_KEY",
      "CREEM_PRODUCT_ID",
      "CREEM_PAYMENT_LINK",
      "CREEM_ONE_TIME_PRODUCT_ID",
      "CREEM_ONE_TIME_PAYMENT_LINK",
    ],
  },
  {
    id: "dodo-payments",
    folder: "nextjs-dodo-payments",
    port: 3534,
    payId: "dodo",
    required: [
      "DODO_API_KEY",
      "DODO_PRODUCT_ID",
      "DODO_PAYMENT_LINK",
      "DODO_ONE_TIME_PRODUCT_ID",
      "DODO_ONE_TIME_PAYMENT_LINK",
    ],
  },
  {
    id: "waffo-pancake",
    folder: "nextjs-waffo-pancake",
    port: 3535,
    payId: "waffo",
    required: [
      "WAFFO_MERCHANT_ID",
      "WAFFO_PRIVATE_KEY",
      "WAFFO_PRODUCT_ID",
      "WAFFO_PRODUCT_LINK",
      "WAFFO_ONE_TIME_PRODUCT_ID",
      "WAFFO_ONE_TIME_PRODUCT_LINK",
    ],
  },
];

export function sampleUrl(sample: Sample): string {
  return `http://localhost:${sample.port}`;
}

// Each sample's own settings; variables already set in the environment win. Only these: SITE_URL
// differs per sample, and the servers started by the config inherit this environment.
for (const { folder, required } of SAMPLES) {
  const file = join(ROOT, folder, ".env.local");
  if (!existsSync(file)) continue;
  const settings = parseEnv(readFileSync(file, "utf8"));
  for (const name of required) process.env[name] ||= settings[name] ?? "";
}

export function missingSettings(sample: Sample): string[] {
  return sample.required.filter((name) => !process.env[name]);
}

export function isConfigured(sample: Sample): boolean {
  return missingSettings(sample).length === 0;
}

export function skipReason(sample: Sample): string {
  return `not set up: add ${missingSettings(sample).join(", ")} to ${sample.folder}/.env.local or set them in the environment`;
}

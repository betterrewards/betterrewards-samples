import { expect, test } from "@playwright/test";
import { openAdmin, signInAsOwner } from "./instance";
import "./providers";

// Connects the providers the way an owner does: paste the key, and the instance checks it,
// creates its webhook and imports the products. Stripe is connected by the local instance.
// Keys are read from each sample's .env.local by providers.ts (the environment wins).
const KEYS = [
  { id: "paddle", label: "Paddle API key", key: process.env.PADDLE_API_KEY },
  { id: "polar", label: "Polar access token", key: process.env.POLAR_ACCESS_TOKEN },
  { id: "creem", label: "Creem API key", key: process.env.CREEM_API_KEY },
  { id: "dodo", label: "Dodo Payments API key", key: process.env.DODO_API_KEY },
  { id: "waffo", label: "Waffo Pancake private key", key: process.env.WAFFO_PRIVATE_KEY },
];

test("connect the providers in the admin", async ({ page }) => {
  await signInAsOwner(page);
  for (const { id, label, key } of KEYS) {
    if (!key) continue;
    await test.step(id, async () => {
      await openAdmin(page, `/admin/${id}`);
      const managed = page.getByText("betterrewards created and manages this endpoint.");
      if (await managed.isVisible()) return; // connected by an earlier run
      await page.getByLabel(new RegExp(`^${label}`)).fill(key);
      if (id === "waffo")
        await page.getByLabel(/^Merchant ID/).fill(process.env.WAFFO_MERCHANT_ID ?? "");
      if (id === "creem") await page.getByLabel("Environment").selectOption("sandbox");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(managed).toBeVisible({ timeout: 60_000 });
    });
  }
});

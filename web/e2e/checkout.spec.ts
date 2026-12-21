import { expect, test, type Page } from "@playwright/test";
import { commissions } from "./instance";
import { pay } from "./pay";

// Arrive from Alice's link, buy with a test card, and check that her 20% is in the instance's
// ledger. The payment reaches it through the provider's real webhook.

type ProviderId = keyof typeof pay;
const PROVIDERS = Object.keys(pay) as ProviderId[];

async function arriveFromAlice(page: Page): Promise<string> {
  await page.goto("/?via=alice");
  await expect(page.getByTestId("referral-banner")).toHaveText("Alice sent you here");
  return page.getByTestId("click-id").innerText();
}

async function buyAndEarn(page: Page, id: ProviderId, way: string, returns = true) {
  const clickId = await arriveFromAlice(page);
  const card = page.getByTestId(id);
  // Providers check that the buyer's email domain accepts mail, so example.com is refused.
  const email = `br-sample-${id}-${way}-${Date.now().toString(36)}@mailinator.com`;
  await (way === "code" ? card.getByRole("button") : card.getByRole("link")).click();
  await pay[id](page, email);
  if (returns) await expect(page).toHaveURL(/localhost:3530\/success/, { timeout: 45_000 });
  // Usually seconds, but a sandbox can take a minute to report a payment.
  await expect.poll(() => commissions(clickId), { timeout: 120_000 }).toBe("earning 400 pending");
}

for (const id of PROVIDERS) {
  test(`${id}: checkout from code`, ({ page }) => buyAndEarn(page, id, "code"));
  // Creem's payment link ends on Creem's own page (see scripts/products.mjs).
  test(`${id}: hosted link`, ({ page }) => buyAndEarn(page, id, "link", id !== "creem"));
}

test("checkout opens without a referral", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("No referral yet.")).toBeVisible();
  await page.getByTestId("dodo").getByRole("button").click();
  await expect(page).toHaveURL(/checkout\.dodopayments\.com/);
});

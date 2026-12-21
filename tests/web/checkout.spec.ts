import { expect, test, type Page } from "@playwright/test";
import { commissions } from "./instance";
import { pay } from "./pay";
import {
  SAMPLES,
  isConfigured,
  sampleUrl,
  skipReason,
  type Sample,
} from "./providers";

// Arrive from Alice's link, buy with a test card, and check that her 20% is in the instance's
// ledger. The payment reaches it through the provider's real webhook. A sample whose settings
// are not set is skipped with the reason.

async function arriveFromAlice(page: Page, sample: Sample): Promise<string> {
  await page.goto(`${sampleUrl(sample)}/?via=alice`);
  await expect(page.getByTestId("referral-banner")).toHaveText("Alice sent you here");
  return page.getByTestId("click-id").innerText();
}

async function buyAndEarn(page: Page, sample: Sample, way: "code" | "link", returns = true) {
  const clickId = await arriveFromAlice(page, sample);
  const section = page.getByTestId(way === "code" ? "way-1" : "way-2");
  // Providers check that the buyer's email domain accepts mail, so example.com is refused.
  const email = `br-sample-${sample.id}-${way}-${Date.now().toString(36)}@mailinator.com`;
  await (way === "code" ? section.getByRole("button") : section.getByRole("link")).click();
  await pay[sample.payId](page, email);
  if (returns)
    await expect(page).toHaveURL(new RegExp(`localhost:${sample.port}/success`), {
      timeout: 45_000,
    });
  // Usually seconds, but a sandbox can take a minute to report a payment.
  await expect.poll(() => commissions(clickId), { timeout: 120_000 }).toBe("earning 400 pending");
}

for (const sample of SAMPLES) {
  test(`${sample.id}: checkout from code`, async ({ page }) => {
    test.skip(!isConfigured(sample), skipReason(sample));
    await buyAndEarn(page, sample, "code");
  });
  // Creem's payment link ends on Creem's own page (see nextjs-creem/scripts/setup.mjs).
  test(`${sample.id}: hosted link`, async ({ page }) => {
    test.skip(!isConfigured(sample), skipReason(sample));
    await buyAndEarn(page, sample, "link", sample.id !== "creem");
  });
}

test("checkout opens without a referral", async ({ page }) => {
  const dodo = SAMPLES.find((sample) => sample.id === "dodo-payments")!;
  test.skip(!isConfigured(dodo), skipReason(dodo));
  await page.goto(`${sampleUrl(dodo)}/`);
  await expect(page.getByText("No referral yet.")).toBeVisible();
  await page.getByTestId("way-1").getByRole("button").click();
  await expect(page).toHaveURL(/checkout\.dodopayments\.com/);
});

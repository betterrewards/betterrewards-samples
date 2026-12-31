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
// ledger: for the subscription and for the one-time payment, each way. The payment reaches it through the provider's real webhook. A sample whose settings
// are not set is skipped with the reason.

async function arriveFromAlice(page: Page, sample: Sample): Promise<string> {
  await page.goto(`${sampleUrl(sample)}/?via=alice`);
  await expect(page.getByTestId("referral-banner")).toHaveText("Alice sent you here");
  return page.getByTestId("click-id").innerText();
}

const PLANS = {
  subscription: { button: /^Subscribe/, earns: "earning 400 pending" }, // 20% of $20
  once: { button: /^Buy once/, earns: "earning 1000 pending" }, // 20% of $50
};
type Plan = keyof typeof PLANS;

async function buyAndEarn(
  page: Page,
  sample: Sample,
  way: "code" | "link",
  plan: Plan,
  returns = true,
) {
  const clickId = await arriveFromAlice(page, sample);
  const section = page.getByTestId(way === "code" ? "way-1" : "way-2");
  // Providers check that the buyer's email domain accepts mail, so example.com is refused. Waffo
  // Pancake takes at most 64 characters for a subscription.
  const email = `br-${sample.id}-${way}-${plan}-${Date.now().toString(36)}@mailinator.com`;
  const role = way === "code" ? "button" : "link";
  await section.getByRole(role, { name: PLANS[plan].button }).click();
  await pay[sample.payId](page, email);
  if (returns)
    await expect(page).toHaveURL(new RegExp(`localhost:${sample.port}/success`), {
      timeout: 45_000,
    });
  // Usually seconds, but a sandbox can take a minute to report a payment.
  await expect.poll(() => commissions(clickId), { timeout: 120_000 }).toBe(PLANS[plan].earns);
}

for (const sample of SAMPLES) {
  for (const plan of ["subscription", "once"] as const) {
    test(`${sample.id}: checkout from code, ${plan}`, async ({ page }) => {
      test.skip(!isConfigured(sample), skipReason(sample));
      await buyAndEarn(page, sample, "code", plan);
    });
    // A Waffo Pancake product link needs the partner's discount code: see discount.spec.ts.
    if (sample.id === "waffo-pancake") continue;
    // Creem's payment link ends on Creem's own page (see nextjs-creem/scripts/setup.mjs).
    test(`${sample.id}: hosted link, ${plan}`, async ({ page }) => {
      test.skip(!isConfigured(sample), skipReason(sample));
      await buyAndEarn(page, sample, "link", plan, sample.id !== "creem");
    });
  }
}

test("checkout opens without a referral", async ({ page }) => {
  const dodo = SAMPLES.find((sample) => sample.id === "dodo-payments")!;
  test.skip(!isConfigured(dodo), skipReason(dodo));
  await page.goto(`${sampleUrl(dodo)}/`);
  await expect(page.getByText("No referral yet.")).toBeVisible();
  await page.getByTestId("way-1").getByRole("button", { name: /^Subscribe/ }).click();
  await expect(page).toHaveURL(/checkout\.dodopayments\.com/);
});

import { expect, test } from "@playwright/test";
import { field, openAdmin, partnerCommissions, signInAsOwner, sql } from "./instance";
import { pay } from "./pay";
import { SAMPLES, isConfigured, sampleUrl, skipReason } from "./providers";

// A program with a customer discount: the instance makes a Stripe coupon and a promotion code per
// partner, and the checkout route applies the code of the partner who sent the buyer.

test("stripe: the partner's discount is applied", async ({ browser, page }) => {
  const stripe = SAMPLES.find((sample) => sample.id === "stripe")!;
  test.skip(!isConfigured(stripe), skipReason(stripe));
  const run = Date.now().toString(36);
  const program = `brn_sample_web ${run}`;
  const partner = `Carol ${run}`;
  const admin = await (await browser.newContext()).newPage();
  try {
    await signInAsOwner(admin);
    await openAdmin(admin, "/admin/programs");
    await admin.getByRole("button", { name: "New program" }).click();
    await field(admin, "Name").fill(program);
    await field(admin, "Landing page URL").fill(`${sampleUrl(stripe)}/`);
    await field(admin, "Percent").fill("20");
    await admin.getByLabel(/customer discount/i).check();
    await field(admin, "Discount %").fill("10");
    await admin.locator("form button[type=submit]").first().click();
    const programId = await expectRow(`select id from programs where name = '${program}'`);

    await openAdmin(admin, "/admin/partners");
    await admin.getByRole("button", { name: "Add partner" }).click();
    await field(admin, "Name").fill(partner);
    await field(admin, "Email").fill(`carol-${run}@example.test`);
    await field(admin, "Program").selectOption(programId);
    await admin.locator("form button[type=submit]").first().click();
    const code = await expectRow(`select c.code from referral_codes c
      join partners p on p.id = c.partner_id where p.name = '${partner}'`);

    const buy = async (button: RegExp, email: string) => {
      await page.goto(`${sampleUrl(stripe)}/?via=${code}`);
      await expect(page.getByTestId("referral-banner")).toHaveText(`${partner} gave you 10% off`);
      await page.getByTestId("way-1").getByRole("button", { name: button }).click();
      await pay.stripe(page, email);
    };
    // 20% of $18, not of $20. The code credits its partner by itself, without the click.
    await buy(/^Subscribe/, `br-sample-discount-${run}@mailinator.com`);
    await expect
      .poll(() => partnerCommissions(partner), { timeout: 120_000 })
      .toBe("earning 360 pending");
    // The same discount on a one-time payment: 20% of $45.
    await buy(/^Buy once/, `br-sample-discount-once-${run}@mailinator.com`);
    await expect
      .poll(() => partnerCommissions(partner), { timeout: 120_000 })
      .toBe("earning 360 pending\nearning 900 pending");
  } finally {
    const coupon = sql(`select coupon_id from programs where name = '${program}'`);
    if (coupon) {
      await fetch(`https://api.stripe.com/v1/coupons/${coupon}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
      });
    }
    await admin.context().close();
  }
});

async function expectRow(query: string): Promise<string> {
  await expect.poll(() => sql(query), { timeout: 30_000 }).not.toBe("");
  return sql(query);
}

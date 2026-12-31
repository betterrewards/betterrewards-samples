import { createRequire } from "node:module";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { field, openAdmin, partnerCommissions, signInAsOwner, sql } from "./instance";
import { pay } from "./pay";
import { ROOT, SAMPLES, isConfigured, sampleUrl, skipReason, type Sample } from "./providers";

// A program with a customer discount: the instance makes a coupon and a promotion code per
// partner, and the sample sells with the code of the partner who sent the buyer.

const sampleById = (id: string) => SAMPLES.find((sample) => sample.id === id)!;

/** Creates a program that gives customers 10% off, with one partner, and returns their code. */
async function discountProgram(admin: Page, sample: Sample, name: string, partner: string) {
  await signInAsOwner(admin);
  await openAdmin(admin, "/admin/programs");
  await admin.getByRole("button", { name: "New program" }).click();
  await field(admin, "Name").fill(name);
  await field(admin, "Landing page URL").fill(`${sampleUrl(sample)}/`);
  await field(admin, "Percent").fill("20");
  await admin.getByLabel(/customer discount/i).check();
  await field(admin, "Discount %").fill("10");
  await admin.locator("form button[type=submit]").first().click();
  const programId = await expectRow(`select id from programs where name = '${name}'`);

  await openAdmin(admin, "/admin/partners");
  await admin.getByRole("button", { name: "Add partner" }).click();
  await field(admin, "Name").fill(partner);
  await field(admin, "Email").fill(`${partner.toLowerCase().replace(" ", "-")}@example.test`);
  await field(admin, "Program").selectOption(programId);
  await admin.locator("form button[type=submit]").first().click();
  return expectRow(`select c.code from referral_codes c
    join partners p on p.id = c.partner_id where p.name = '${partner}'`);
}

/** Buys both plans: 20% of $18 and of $45, not of $20 and $50. */
async function buyBoth(buy: (button: RegExp, plan: string) => Promise<void>, partner: string) {
  await buy(/^Subscribe/, "subscription");
  await expect
    .poll(() => partnerCommissions(partner), { timeout: 120_000 })
    .toBe("earning 360 pending");
  await buy(/^Buy once/, "once");
  await expect
    .poll(() => partnerCommissions(partner), { timeout: 120_000 })
    .toBe("earning 360 pending\nearning 900 pending");
}

test("stripe: the partner's discount is applied", async ({ browser, page }) => {
  const stripe = sampleById("stripe");
  test.skip(!isConfigured(stripe), skipReason(stripe));
  const run = Date.now().toString(36);
  const program = `brn_sample_web ${run}`;
  const partner = `Carol ${run}`;
  const admin = await (await browser.newContext()).newPage();
  try {
    const code = await discountProgram(admin, stripe, program, partner);
    // The code credits its partner by itself, without the click.
    await buyBoth(async (button, plan) => {
      await page.goto(`${sampleUrl(stripe)}/?via=${code}`);
      await expect(page.getByTestId("referral-banner")).toHaveText(`${partner} gave you 10% off`);
      await page.getByTestId("way-1").getByRole("button", { name: button }).click();
      await pay.stripe(page, `br-sample-discount-${plan}-${run}@mailinator.com`);
    }, partner);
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

test("waffo-pancake: product links carry the partner's code", async ({ browser, page }) => {
  const waffo = sampleById("waffo-pancake");
  test.skip(!isConfigured(waffo), skipReason(waffo));
  const other = SAMPLES.find((sample) => sample !== waffo && isConfigured(sample));
  test.skip(
    other !== undefined,
    `the instance creates codes in the first provider it is connected to, here ${other?.id}`,
  );
  const run = Date.now().toString(36);
  const program = `brn_sample_web ${run}`;
  const partner = `Dave ${run}`;
  const admin = await (await browser.newContext()).newPage();
  try {
    const code = await discountProgram(admin, waffo, program, partner);
    await expectRow(`select 1 from promotion_codes c join partners p on p.id = c.partner_id
      where p.name = '${partner}' and c.external_id like 'PMC_%'`);
    await buyBoth(async (button, plan) => {
      await page.goto(`${sampleUrl(waffo)}/?via=${code}`);
      await expect(page.getByTestId("referral-banner")).toHaveText(`${partner} gave you 10% off`);
      const link = page.getByTestId("way-2").getByRole("link", { name: button });
      await expect(link).toHaveAttribute("href", /discount_code=/);
      await link.click();
      await pay.waffo(page, `br-sample-discount-${plan}-${run}@mailinator.com`);
      await expect(page).toHaveURL(new RegExp(`localhost:${waffo.port}/success`));
    }, partner);
  } finally {
    const coupon = sql(`select coupon_id from programs where name = '${program}'`);
    if (coupon) {
      // The sample's own SDK: Waffo Pancake signs its calls.
      const require = createRequire(join(ROOT, waffo.folder, "package.json"));
      const { WaffoPancake } = require("@waffo/pancake-ts");
      await new WaffoPancake({
        merchantId: process.env.WAFFO_MERCHANT_ID,
        privateKey: process.env.WAFFO_PRIVATE_KEY,
      }).coupons.deactivate({ id: coupon });
    }
    await admin.context().close();
  }
});

async function expectRow(query: string): Promise<string> {
  await expect.poll(() => sql(query), { timeout: 30_000 }).not.toBe("");
  return sql(query);
}

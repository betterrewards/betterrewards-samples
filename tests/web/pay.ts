import { expect, type Frame, type Locator, type Page } from "@playwright/test";

// Pays each provider's own checkout page with its test card. These pages belong to the
// providers: when one changes, this is the file to update.

/** The first frame (the page itself included) that shows `selector`. */
async function frameWith(page: Page, selector: string): Promise<Frame> {
  let found: Frame | undefined;
  await expect(async () => {
    for (const frame of page.frames()) {
      if (await frame.locator(selector).first().isVisible()) found = frame;
    }
    expect(found, `${selector} on ${page.url()}`).toBeTruthy();
  }).toPass({ timeout: 60_000 });
  return found!;
}

async function fillIfEmpty(field: Locator, value: string): Promise<void> {
  const input = field.first();
  if (!(await input.isVisible()) || !(await input.isEditable())) return;
  if (!(await input.inputValue())) await input.fill(value);
}

/**
 * Clicks a pay button until the browser reaches the page after the payment: this app's /success,
 * or the provider's own return page. One click is often not enough: forms ignore it while the card
 * is being checked, or ask for another after recalculating tax.
 */
async function submit(page: Page, button: Locator): Promise<void> {
  const paid = /\/(success|return)(\?|$)/;
  await expect(async () => {
    if (paid.test(page.url())) return;
    await button.click({ timeout: 5_000 }).catch(() => undefined);
    await expect(page).toHaveURL(paid, { timeout: 15_000 });
  }).toPass({ timeout: 60_000 });
}

async function stripe(page: Page, email: string): Promise<void> {
  await page.waitForURL(/(checkout|buy)\.stripe\.com/);
  // The whole form sits in the page or in one frame, depending on the layout Stripe serves.
  const number = "#cardNumber, #payment-numberInput, input[name=number]";
  const form = await frameWith(page, number);
  await fillIfEmpty(form.locator("#email, input[type=email], input[name=email]"), email);
  await form.locator(number).first().pressSequentially("4242424242424242");
  const expiry = "#cardExpiry, #payment-expiryInput, input[name=expiry]";
  await form.locator(expiry).first().pressSequentially("1234");
  await form
    .locator("#cardCvc, #payment-cvcInput, input[name=cvc]")
    .first()
    .pressSequentially("123");
  await fillIfEmpty(form.getByPlaceholder(/^(First and last|Full) name/), "Test Buyer");
  await form
    .getByRole("combobox", { name: /^Country/ })
    .first()
    .selectOption("US");
  await form.getByPlaceholder("ZIP").first().fill("10001");
  // Saving the card for next time would ask for a phone number.
  const saveCard = form.getByRole("checkbox", { name: /^Save my info/ });
  // Stripe ignores a click while it still updates the form: try again until it holds.
  await expect(async () => {
    if (!(await saveCard.isVisible()) || !(await saveCard.isChecked())) return;
    await saveCard.dispatchEvent("click");
    await expect(saveCard).not.toBeChecked({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await submit(page, form.getByRole("button", { name: /^(Subscribe|Pay)( and |$)/ }).last());
}

async function paddle(page: Page, email: string): Promise<void> {
  const details = "[data-testid=combinedAuthenticationLocationFormSubmitButton]";
  const card = "[data-testid=cardNumberInput]";
  const checkout = await frameWith(page, `${details}, ${card}`);
  if (await checkout.locator(details).isVisible()) {
    await checkout.getByTestId("authenticationEmailInput").fill(email);
    await checkout.getByTestId("countriesSelect").selectOption("US");
    await checkout.getByTestId("postcodeInput").fill("10001");
    await checkout.locator(details).click();
  }
  await checkout.locator(card).pressSequentially("4242424242424242");
  await checkout.getByTestId("cardholderNameInput").fill("Test Buyer");
  await checkout.getByTestId("expiryDateField").pressSequentially("1234");
  await checkout.getByTestId("cardVerificationValueInput").pressSequentially("100");
  await submit(page, checkout.getByTestId("cardPaymentFormSubmitButton"));
}

async function polar(page: Page, email: string): Promise<void> {
  const card = await frameWith(page, "input[name=number], input[autocomplete=cc-number]");
  await fillIfEmpty(page.locator("input[name=customer_email], input[type=email]"), email);
  await fillIfEmpty(page.locator("input[name=customer_name], input[name=name]"), "Test Buyer");
  await card
    .locator("input[name=number], input[autocomplete=cc-number]")
    .first()
    .fill("4242424242424242");
  await card.locator("input[name=expiry], input[autocomplete=cc-exp]").first().fill("1234");
  await card.locator("input[name=cvc], input[autocomplete=cc-csc]").first().fill("123");
  // Polar recalculates tax while the form is filled, which can close an open menu: try again.
  const choose = async (label: string, option: string) => {
    const empty = page.getByRole("combobox").filter({ hasText: new RegExp(`^${label}$`) });
    await expect(async () => {
      if ((await empty.count()) === 0) return;
      await empty.first().click({ timeout: 2_000 });
      await page.keyboard.type(option);
      await page
        .getByRole("option", { name: option, exact: true })
        .first()
        .click({ timeout: 2_000 });
      await expect(empty).toHaveCount(0, { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  };
  await choose("Country", "United States");
  // Polar preselects the country from the buyer's address; only some countries ask for more.
  const street = page.getByPlaceholder("Street address", { exact: true });
  await street.waitFor({ timeout: 3_000 }).catch(() => undefined);
  await fillIfEmpty(street, "1 Main St");
  await fillIfEmpty(page.getByPlaceholder("Postal code", { exact: true }), "10001");
  await fillIfEmpty(page.getByPlaceholder("City", { exact: true }), "New York");
  await choose("State", "New York");
  await submit(page, page.getByRole("button", { name: /^(Subscribe|Pay)/ }).last());
}

async function creem(page: Page, email: string): Promise<void> {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Full name", { exact: true }).fill("Test Buyer");
  await page.getByRole("button", { name: "Continue to payment" }).click();
  const card = await frameWith(page, "input[autocomplete=cc-number]");
  await card.locator("input[autocomplete=cc-number]").pressSequentially("4111111111111111");
  await card.locator("input[autocomplete=cc-exp]").pressSequentially("1234");
  await card.locator("input[autocomplete=cc-csc]").pressSequentially("123");
  await page.locator("input[autocomplete=cc-name]").fill("Test Buyer");
  await submit(page, page.getByRole("button", { name: /^(Pay \$|Subscribe)/ }));
}

async function dodo(page: Page, email: string): Promise<void> {
  const card = await frameWith(page, "input[autocomplete=cc-number]");
  await fillIfEmpty(page.locator("input[name=email]"), email);
  const pay = card.getByRole("button", { name: /^(Pay|Subscribe)/ });
  // The card form can drop keystrokes while it loads: type again until it is complete.
  await expect(async () => {
    for (const [name, value] of [
      ["cc-number", "4242424242424242"],
      ["cc-exp", "0632"],
      ["cc-csc", "123"],
    ]) {
      const input = card.locator(`input[autocomplete="${name}"]`);
      await input.clear();
      await input.pressSequentially(value!, { delay: 30 });
    }
    await fillIfEmpty(card.locator("input[autocomplete=name]"), "Test Buyer");
    const country = card.locator("select[autocomplete=country]");
    if (await country.isVisible()) await country.selectOption("US");
    await fillIfEmpty(card.locator("input[autocomplete=postal-code]"), "10001");
    await expect(pay).not.toHaveAttribute("aria-disabled", "true", { timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await submit(page, pay);
}

async function waffo(page: Page, email: string): Promise<void> {
  const card = await frameWith(page, 'input[aria-label="Card number"]');
  await fillIfEmpty(page.locator("#co-email"), email);
  for (const [label, value] of [
    ["Card number", "4576750000000110"],
    ["Expiry", "1230"],
    ["CVV", "123"],
  ]) {
    const input = card.locator(`input[aria-label="${label}"]`);
    // The form can drop keystrokes while it loads: type again until the field is complete.
    await expect(async () => {
      await input.clear();
      await input.pressSequentially(value!, { delay: 40 });
      expect((await input.inputValue()).replace(/\D/g, "")).toBe(value);
    }).toPass({ timeout: 30_000 });
  }
  await fillIfEmpty(card.locator("input:visible").last(), "Test Buyer");
  await submit(page, page.getByRole("button", { name: /^(Pay|Subscribe)/ }).first());
}

export const pay = { stripe, paddle, polar, creem, dodo, waffo };

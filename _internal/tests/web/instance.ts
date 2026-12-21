import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const INSTANCE_SH = join(ROOT, "_internal/local-instance/instance.sh");
const INSTANCE_ENV = join(ROOT, "_internal/local-instance/.br-local/instance.env");

/** The local instance's public address (../../local-instance/instance.sh writes ../../local-instance/.br-local/instance.env). */
export function instanceUrl(): string {
  return /^APP_URL=(.*)$/m.exec(readFileSync(INSTANCE_ENV, "utf8"))![1]!;
}

export function sql(query: string): string {
  return execFileSync(INSTANCE_SH, ["sql", query], { encoding: "utf8" }).trim();
}

const ledger = (join: string) =>
  sql(`select e.kind || ' ' || e.amount || ' ' || e.state from commission_entries e
    join referrals r on r.id = e.referral_id ${join} order by e.created_at`);

/** What a click earned, as "kind amount state" lines. */
export function commissions(clickId: string): string {
  if (!/^clk_[0-9a-f]{32}$/.test(clickId)) throw new Error(`not a click id: ${clickId}`);
  return ledger(`where r.click_id = '${clickId}'`);
}

/** What a partner earned. */
export const partnerCommissions = (name: string) =>
  ledger(`join partners p on p.id = r.partner_id where p.name = '${name}'`);

/** Opens an instance page and waits for it to be interactive. */
export async function openAdmin(page: Page, path: string): Promise<void> {
  await page.goto(`${instanceUrl()}${path}`);
  await page.waitForLoadState("networkidle");
}

/** The control under an admin form label (required labels end in an asterisk). */
export function field(page: Page, label: string): Locator {
  return page
    .locator(
      `xpath=//label[normalize-space()="${label}" or normalize-space()="${label}*" or normalize-space()="${label} *"]/..//*[self::input or self::select or self::textarea]`,
    )
    .first();
}

/** Signs in as the owner with the link from the local inbox. */
export async function signInAsOwner(page: Page): Promise<void> {
  const since = Date.now();
  await openAdmin(page, "/login");
  await page.getByLabel("Email address", { exact: true }).fill("owner@example.test");
  await page.getByRole("button", { name: "Email me a link" }).click();
  let link: string | undefined;
  await expect(async () => {
    const inbox = "http://localhost:3522/api/v1";
    const { messages } = await (await fetch(`${inbox}/search?query=to:owner@example.test`)).json();
    const newest = messages.find((mail: { Created: string }) => Date.parse(mail.Created) > since);
    const mail = await (await fetch(`${inbox}/message/${newest.ID}`)).json();
    link = /https?:\/\/\S+/.exec(mail.Text)?.[0];
    expect(link).toBeTruthy();
  }).toPass({ timeout: 30_000 });
  await page.goto(link!);
  await expect(page).not.toHaveURL(/\/login/);
}

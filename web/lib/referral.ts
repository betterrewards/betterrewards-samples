import { cookies } from "next/headers";

/**
 * The click id the BetterRewards snippet stored when the visitor arrived from a partner's link,
 * as checkout metadata: `{ betterrewards_referral: "clk_…" }`, or `{}` without a referral.
 *
 * This is the whole server-side integration. The value needs no checking: the instance ignores
 * anything that is not one of its own click ids.
 */
export async function referralMetadata(): Promise<Record<string, string>> {
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  return clickId ? { betterrewards_referral: clickId } : {};
}

/**
 * Optional: the Stripe promotion code of the referring partner, when the program gives customers
 * a discount. Null without a referral or a discount, or when the instance does not answer in
 * time: a checkout should never wait for it.
 */
export async function stripePromotionCode(): Promise<string | null> {
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  if (!clickId) return null;
  try {
    const url = new URL("/api/track/attribution", process.env.BR_INSTANCE_URL);
    url.searchParams.set("id", clickId);
    const response = await fetch(url, { signal: AbortSignal.timeout(2000), cache: "no-store" });
    const referral = response.ok ? await response.json() : null;
    const id: unknown = referral?.promotionCode?.id;
    // The instance keeps codes in one provider. Only Stripe's ids start with promo_.
    return typeof id === "string" && id.startsWith("promo_") ? id : null;
  } catch {
    return null;
  }
}

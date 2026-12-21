import { cookies } from "next/headers";

export async function POST() {
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const response = await fetch(`${process.env.CREEM_API_URL}/v1/checkouts`, {
    method: "POST",
    headers: { "x-api-key": process.env.CREEM_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({
      product_id: process.env.CREEM_PRODUCT_ID,
      success_url: `${process.env.SITE_URL}/success`,
      // Creem keeps this on the subscription, so renewals are credited too.
      metadata: clickId ? { betterrewards_referral: clickId } : {},
    }),
  });
  if (!response.ok) throw new Error(`Creem: ${response.status} ${await response.text()}`);

  const checkout: { checkout_url: string } = await response.json();
  return Response.redirect(checkout.checkout_url, 303);
}

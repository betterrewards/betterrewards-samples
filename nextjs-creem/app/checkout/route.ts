import { cookies } from "next/headers";

export async function POST(request: Request) {
  // Which button was clicked. Sell only one of the two? Keep its value below and drop this line.
  const once = (await request.formData()).get("plan") === "once";
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const response = await fetch(`${process.env.CREEM_API_URL}/v1/checkouts`, {
    method: "POST",
    headers: { "x-api-key": process.env.CREEM_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({
      product_id: once ? process.env.CREEM_ONE_TIME_PRODUCT_ID : process.env.CREEM_PRODUCT_ID,
      success_url: `${process.env.SITE_URL}/success`,
      // Credits the partner. Creem keeps it on a subscription, so renewals count too.
      metadata: clickId ? { betterrewards_referral: clickId } : {},
    }),
  });
  if (!response.ok) throw new Error(`Creem: ${response.status} ${await response.text()}`);

  const checkout: { checkout_url: string } = await response.json();
  return Response.redirect(checkout.checkout_url, 303);
}

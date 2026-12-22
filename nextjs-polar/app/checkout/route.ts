import { cookies } from "next/headers";

export async function POST(request: Request) {
  // Which button was clicked. Sell only one of the two? Keep its value below and drop this line.
  const once = (await request.formData()).get("plan") === "once";
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const response = await fetch(`${process.env.POLAR_API_URL}/v1/checkouts/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.POLAR_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      products: [once ? process.env.POLAR_ONE_TIME_PRODUCT_ID : process.env.POLAR_PRODUCT_ID],
      success_url: `${process.env.SITE_URL}/success`,
      // Credits the partner. Polar copies it to the order and the subscription, so renewals count too.
      metadata: clickId ? { betterrewards_referral: clickId } : {},
    }),
  });
  if (!response.ok) throw new Error(`Polar: ${response.status} ${await response.text()}`);

  const checkout: { url: string } = await response.json();
  return Response.redirect(checkout.url, 303);
}

import { cookies } from "next/headers";

export async function POST(request: Request) {
  // Which button was clicked. Sell only one of the two? Keep its value below and drop this line.
  const once = (await request.formData()).get("plan") === "once";
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const response = await fetch(`${process.env.DODO_API_URL}/checkouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.DODO_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      product_cart: [
        {
          product_id: once ? process.env.DODO_ONE_TIME_PRODUCT_ID : process.env.DODO_PRODUCT_ID,
          quantity: 1,
        },
      ],
      return_url: `${process.env.SITE_URL}/success`,
      // Credits the partner. Dodo copies it to a subscription, so renewals count too.
      metadata: clickId ? { betterrewards_referral: clickId } : {},
    }),
  });
  if (!response.ok) throw new Error(`Dodo Payments: ${response.status} ${await response.text()}`);

  const checkout: { checkout_url: string } = await response.json();
  return Response.redirect(checkout.checkout_url, 303);
}

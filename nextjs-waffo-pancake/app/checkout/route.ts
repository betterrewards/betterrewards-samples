import { cookies } from "next/headers";
import { WaffoPancake } from "@waffo/pancake-ts";

export async function POST(request: Request) {
  // Which button was clicked. Sell only one of the two? Keep its value below and drop this line.
  const once = (await request.formData()).get("plan") === "once";
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const waffo = new WaffoPancake({
    merchantId: process.env.WAFFO_MERCHANT_ID!,
    privateKey: process.env.WAFFO_PRIVATE_KEY!,
  });

  const session = await waffo.checkout.createSession({
    productId: once ? process.env.WAFFO_ONE_TIME_PRODUCT_ID! : process.env.WAFFO_PRODUCT_ID!,
    currency: "USD",
    successUrl: `${process.env.SITE_URL}/success`,
    // Credits the partner. Waffo Pancake keeps it on a subscription, so renewals count too.
    metadata: clickId ? { betterrewards_referral: clickId } : {},
    // Optional: let the buyer type a partner's code.
    allowPromotionCodes: true,
  });

  return Response.redirect(session.checkoutUrl, 303);
}

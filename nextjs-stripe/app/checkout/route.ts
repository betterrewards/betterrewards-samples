import { cookies } from "next/headers";
import Stripe from "stripe";
import { partnerPromotionCode } from "@/lib/partner-discount";

export async function POST(request: Request) {
  // Which button was clicked. Sell only one of the two? Keep its value below and drop this line.
  const once = (await request.formData()).get("plan") === "once";
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const promotionCode = await partnerPromotionCode(clickId);

  const session = await stripe.checkout.sessions.create({
    mode: once ? "payment" : "subscription",
    line_items: [
      {
        price: once ? process.env.STRIPE_ONE_TIME_PRICE_ID! : process.env.STRIPE_PRICE_ID!,
        quantity: 1,
      },
    ],
    success_url: `${process.env.SITE_URL}/success`,
    cancel_url: process.env.SITE_URL,
    // Credits the partner: for the one payment, or for the first one and every renewal.
    metadata: clickId ? { betterrewards_referral: clickId } : {},
    // Optional: apply the partner's discount, or let the buyer type a code.
    ...(promotionCode
      ? { discounts: [{ promotion_code: promotionCode }] }
      : { allow_promotion_codes: true }),
  });

  return Response.redirect(session.url!, 303);
}

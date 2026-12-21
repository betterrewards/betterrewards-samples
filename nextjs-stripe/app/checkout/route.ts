import { cookies } from "next/headers";
import Stripe from "stripe";
import { partnerPromotionCode } from "@/lib/partner-discount";

export async function POST() {
  const clickId = (await cookies()).get("betterrewards_referral")?.value;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const promotionCode = await partnerPromotionCode(clickId);

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: process.env.STRIPE_PRICE_ID!, quantity: 1 }],
    success_url: `${process.env.SITE_URL}/success`,
    cancel_url: process.env.SITE_URL,
    // Credits the partner for this payment and every renewal.
    metadata: clickId ? { betterrewards_referral: clickId } : {},
    // Optional: apply the partner's discount, or let the buyer type a code.
    ...(promotionCode
      ? { discounts: [{ promotion_code: promotionCode }] }
      : { allow_promotion_codes: true }),
  });

  return Response.redirect(session.url!, 303);
}

"use client";

import { useEffect, useState, type ReactNode } from "react";

declare global {
  interface Window {
    /** The tracking snippet. */
    BetterRewards?: { getPromotionCode(): Promise<{ id: string; code: string } | null> };
  }
}

/**
 * Way 2: a product link cannot carry the click id, but it can carry the partner's discount code.
 * That gives the buyer the discount and credits the partner.
 */
export function ProductLink({ href, children }: { href: string; children: ReactNode }) {
  const [url, setUrl] = useState(href);

  useEffect(() => {
    let cancelled = false;
    async function addCode() {
      // The snippet may load after this component mounts: wait for it to appear.
      for (let i = 0; i < 50 && !window.BetterRewards; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const promotion = await window.BetterRewards?.getPromotionCode();
      // The instance keeps codes in one provider. Only Waffo Pancake's ids start with PMC_.
      if (cancelled || !promotion?.id.startsWith("PMC_")) return;
      const link = new URL(href);
      link.searchParams.set("discount_code", promotion.code);
      setUrl(link.toString());
    }
    void addCode();
    return () => {
      cancelled = true;
    };
  }, [href]);

  return (
    <a className="link" href={url}>
      {children}
    </a>
  );
}

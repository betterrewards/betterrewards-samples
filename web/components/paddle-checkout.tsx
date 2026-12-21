"use client";

import { initializePaddle, type Paddle } from "@paddle/paddle-js";
import { useEffect, useRef, useState } from "react";

/** Paddle opens its checkout in the browser, so it needs no route of our own. */
export function PaddleCheckout({ token, priceId }: { token: string; priceId: string }) {
  const [paddle, setPaddle] = useState<Paddle>();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void initializePaddle({
      token,
      environment: token.startsWith("test_") ? "sandbox" : "production",
      checkout: { settings: { successUrl: `${location.origin}/success` } },
    }).then(setPaddle);
  }, [token]);

  const items = [{ priceId, quantity: 1 }];

  function openCheckout() {
    const clickId = window.BetterRewards?.getClickId();
    paddle?.Checkout.open({
      items,
      // Paddle copies this to the subscription, so renewals are credited too.
      ...(clickId ? { customData: { betterrewards_referral: clickId } } : {}),
    });
  }

  return (
    <>
      <button
        type="button"
        className="buy"
        aria-label="Buy with Paddle"
        onClick={openCheckout}
        disabled={!paddle}
      >
        Buy
      </button>
      {/* No code: Paddle.js opens this button itself, and the snippet adds the click to it. */}
      <a href="#" className="paddle_button link" data-items={JSON.stringify(items)}>
        paddle_button
      </a>
    </>
  );
}

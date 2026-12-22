"use client";

import { initializePaddle, type Paddle } from "@paddle/paddle-js";
import { useEffect, useState } from "react";

declare global {
  interface Window {
    /** The tracking snippet. */
    BetterRewards?: { getClickId(): string | null };
  }
}

let paddlePromise: ReturnType<typeof initializePaddle> | undefined;

/** Initialises Paddle.js once, for both ways below. */
function loadPaddle(token: string) {
  paddlePromise ??= initializePaddle({
    token,
    environment: token.startsWith("test_") ? "sandbox" : "production",
    checkout: { settings: { successUrl: `${location.origin}/success` } },
  });
  return paddlePromise;
}

type Props = {
  token: string;
  /** A recurring price sells a subscription, a one-time price a single payment. */
  priceId: string;
  label: string;
};

/** Way 1: Paddle opens its checkout in the browser, so it needs no route of our own. */
export function BuyButton({ token, priceId, label }: Props) {
  const [paddle, setPaddle] = useState<Paddle>();

  useEffect(() => {
    void loadPaddle(token).then(setPaddle);
  }, [token]);

  function openCheckout() {
    const clickId = window.BetterRewards?.getClickId();
    paddle?.Checkout.open({
      items: [{ priceId, quantity: 1 }],
      // Credits the partner. Paddle copies it to a subscription, so renewals count too.
      ...(clickId ? { customData: { betterrewards_referral: clickId } } : {}),
    });
  }

  return (
    <button type="button" className="buy" onClick={openCheckout} disabled={!paddle}>
      {label}
    </button>
  );
}

/** Way 2: Paddle.js opens this button itself, and the snippet adds the click id to it. */
export function PaddleButton({ token, priceId, label }: Props) {
  useEffect(() => {
    void loadPaddle(token);
  }, [token]);

  const items = [{ priceId, quantity: 1 }];

  return (
    <a href="#" className="paddle_button link" data-items={JSON.stringify(items)}>
      {label}
    </a>
  );
}

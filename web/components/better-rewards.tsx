"use client";

import Script from "next/script";
import { useState } from "react";

type Referral = {
  partner: { name: string };
  discount: { percentOff: number; duration: string; months: number | null } | null;
  promotionCode: { code: string; id: string } | null;
};

declare global {
  interface Window {
    BetterRewards?: {
      /** The click id once the landing request finished, or null without a referral. */
      ready: Promise<string | null>;
      getClickId(): string | null;
      getReferral(): Promise<Referral | null>;
    };
  }
}

/**
 * The tracking snippet. The script alone is the integration: it records a visit to `?via=<code>`,
 * stores the click id in the `betterrewards_referral` cookie and tags hosted checkout links. In
 * your own app put just `<Script src="…/v1/br.js" />` in the root layout.
 *
 * Everything else here is optional: a banner naming the partner, and a line that shows what the
 * snippet stored so you can follow the sample.
 */
export function BetterRewards({ instanceUrl }: { instanceUrl: string }) {
  const [state, setState] = useState<{ clickId: string | null; referral: Referral | null }>();
  const [failed, setFailed] = useState(false);

  async function load() {
    const clickId = (await window.BetterRewards?.ready) ?? null;
    const referral = (await window.BetterRewards?.getReferral()) ?? null;
    setState({ clickId, referral });
  }

  const { clickId, referral } = state ?? { clickId: null, referral: null };
  return (
    <>
      <Script
        src={`${instanceUrl}/v1/br.js`}
        strategy="afterInteractive"
        onReady={() => void load()}
        onError={() => setFailed(true)}
      />
      {referral && (
        <p className="banner" data-testid="referral-banner">
          {referral.discount
            ? `${referral.partner.name} gave you ${referral.discount.percentOff}% off`
            : `${referral.partner.name} sent you here`}
        </p>
      )}
      <p className="status">
        {failed ? (
          <>Could not load the snippet from {instanceUrl}. Is the instance running?</>
        ) : clickId ? (
          <>
            Referral stored: <code data-testid="click-id">{clickId}</code>
          </>
        ) : state ? (
          <>
            No referral yet. Open <a href="/?via=alice">/?via=alice</a> to arrive from a partner’s
            link.
          </>
        ) : (
          <>Loading the snippet…</>
        )}
      </p>
    </>
  );
}

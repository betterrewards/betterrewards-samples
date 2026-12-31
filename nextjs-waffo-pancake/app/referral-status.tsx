"use client";

import { useEffect, useState } from "react";

type Referral = {
  partner: { name: string };
  discount: { percentOff: number; duration: string; months: number | null } | null;
};

type Snippet = {
  /** The click id once the landing request finished, or null without a referral. */
  ready: Promise<string | null>;
  getReferral(): Promise<Referral | null>;
};

type State = { clickId: string | null; referral: Referral | null };

/** Only for following along: shows what the snippet stored. It does not load the snippet itself. */
export function ReferralStatus() {
  const [state, setState] = useState<State>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        // The snippet may load before or after this component mounts: wait for it to appear.
        const snippet = () => (window as Window & { BetterRewards?: Snippet }).BetterRewards;
        for (let i = 0; i < 50 && !snippet(); i++) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        if (!snippet()) throw new Error("the snippet did not load");
        const clickId = await snippet()!.ready;
        const referral = await snippet()!.getReferral();
        if (!cancelled) setState({ clickId, referral });
      } catch {
        if (!cancelled) setFailed(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const { clickId, referral } = state ?? { clickId: null, referral: null };
  return (
    <>
      {referral && (
        <p className="banner" data-testid="referral-banner">
          {referral.discount
            ? `${referral.partner.name} gave you ${referral.discount.percentOff}% off`
            : `${referral.partner.name} sent you here`}
        </p>
      )}
      <p className="status">
        {failed ? (
          <>Could not load the snippet. Is the instance running?</>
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

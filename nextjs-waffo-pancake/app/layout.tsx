import type { Metadata } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import { ReferralStatus } from "./referral-status";
import "./globals.css";

export const metadata: Metadata = {
  title: "BR Sample Pro",
  description: "Sample checkout for BetterRewards",
};

// Read .env.local when a page is opened, not when it is built.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  const instanceUrl = process.env.BR_INSTANCE_URL ?? "http://localhost:3520";
  return (
    <html lang="en">
      <body>
        {/* Records a ?via=<code> visit and stores the click id in the betterrewards_referral cookie. */}
        <Script src={`${instanceUrl}/v1/br.js`} strategy="afterInteractive" />
        <ReferralStatus />
        <main>{children}</main>
      </body>
    </html>
  );
}

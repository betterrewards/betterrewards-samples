import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BetterRewards } from "@/components/better-rewards";
import "./globals.css";

export const metadata: Metadata = {
  title: "BR Sample (Web)",
  description:
    "Sample checkout for BetterRewards with Stripe, Paddle, Polar, Creem and Dodo Payments",
};

// Read .env.local when a page is opened, not when it is built.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <BetterRewards instanceUrl={process.env.BR_INSTANCE_URL ?? "http://localhost:3520"} />
        <main>{children}</main>
      </body>
    </html>
  );
}

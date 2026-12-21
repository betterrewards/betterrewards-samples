import Link from "next/link";

export default function SuccessPage() {
  return (
    <header>
      <h1>Payment received</h1>
      <p>
        The provider now tells your BetterRewards instance about the payment. The commission shows
        up under Commissions in a few seconds.
      </p>
      <p>
        <Link href="/">Back to pricing</Link>
      </p>
    </header>
  );
}

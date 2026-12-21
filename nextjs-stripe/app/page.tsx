export default function PricingPage() {
  const missing = ["STRIPE_SECRET_KEY", "STRIPE_PRICE_ID"].filter((name) => !process.env[name]);
  const paymentLink = process.env.STRIPE_PAYMENT_LINK;

  return (
    <>
      <header>
        <h1>BR Sample Pro</h1>
        <p>$20 per month.</p>
      </header>
      <div className="providers">
        <section data-testid="way-1">
          <h2>Way 1: Checkout Session from your server</h2>
          <p>Your server creates a Checkout Session and passes the stored click id as metadata.</p>
          {missing.length > 0 ? (
            <Missing names={missing} />
          ) : (
            <form action="/checkout" method="post">
              <button className="buy" aria-label="Buy with Stripe">
                Buy
              </button>
            </form>
          )}
          <p className="hint">
            File to look at: <code>app/checkout/route.ts</code>
          </p>
        </section>
        <section data-testid="way-2">
          <h2>Way 2: Payment Link</h2>
          <p>Link to a Stripe Payment Link; the snippet adds the click id when a buyer clicks it.</p>
          {paymentLink ? (
            <a className="link" href={paymentLink}>
              Payment Link
            </a>
          ) : (
            <Missing names={["STRIPE_PAYMENT_LINK"]} />
          )}
          <p className="hint">
            File to look at: <code>app/layout.tsx</code>
          </p>
        </section>
      </div>
    </>
  );
}

function Missing({ names }: { names: string[] }) {
  return (
    <p className="missing">
      Not set up. Add{" "}
      {names.map((name, index) => (
        <span key={name}>
          {index > 0 && " and "}
          <code>{name}</code>
        </span>
      ))}{" "}
      to <code>.env.local</code>, or run <code>npm run setup</code>.
    </p>
  );
}

export default function PricingPage() {
  const missing = ["POLAR_ACCESS_TOKEN", "POLAR_PRODUCT_ID"].filter((name) => !process.env[name]);
  const checkoutLink = process.env.POLAR_CHECKOUT_LINK;

  return (
    <>
      <header>
        <h1>BR Sample Pro</h1>
        <p>$20 per month.</p>
      </header>
      <div className="providers">
        <section data-testid="way-1">
          <h2>Way 1: Checkout from your server</h2>
          <p>Your server creates a checkout through Polar’s API and passes the stored click id as metadata.</p>
          {missing.length > 0 ? (
            <Missing names={missing} />
          ) : (
            <form action="/checkout" method="post">
              <button className="buy" aria-label="Buy with Polar">
                Buy
              </button>
            </form>
          )}
          <p className="hint">
            File to look at: <code>app/checkout/route.ts</code>
          </p>
        </section>
        <section data-testid="way-2">
          <h2>Way 2: Checkout Link</h2>
          <p>Link to a Polar Checkout Link; the snippet adds the click id when a buyer clicks it.</p>
          {checkoutLink ? (
            <a className="link" href={checkoutLink}>
              Checkout Link
            </a>
          ) : (
            <Missing names={["POLAR_CHECKOUT_LINK"]} />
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

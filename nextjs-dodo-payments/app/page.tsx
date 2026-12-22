export default function PricingPage() {
  const missing = ["DODO_API_KEY", "DODO_PRODUCT_ID", "DODO_ONE_TIME_PRODUCT_ID"].filter(
    (name) => !process.env[name],
  );
  const paymentLink = process.env.DODO_PAYMENT_LINK;
  const oneTimePaymentLink = process.env.DODO_ONE_TIME_PAYMENT_LINK;

  return (
    <>
      <header>
        <h1>BR Sample Pro</h1>
        <p>$20 a month, or $50 once.</p>
      </header>
      <div className="providers">
        <section data-testid="way-1">
          <h2>Way 1: Checkout from your server</h2>
          <p>Your server creates a checkout session through Dodo Payments’ API and passes the stored click id as metadata.</p>
          {missing.length > 0 ? (
            <Missing names={missing} />
          ) : (
            <form className="buttons" action="/checkout" method="post">
              <button className="buy" name="plan" value="subscription">
                Subscribe, $20 a month
              </button>
              <button className="buy" name="plan" value="once">
                Buy once, $50
              </button>
            </form>
          )}
          <p className="hint">
            File to look at: <code>app/checkout/route.ts</code>
          </p>
        </section>
        <section data-testid="way-2">
          <h2>Way 2: Payment link</h2>
          <p>Link to a Dodo Payments payment link; the snippet adds the click id when a buyer clicks it.</p>
          {paymentLink && oneTimePaymentLink ? (
            <div className="buttons">
              <a className="link" href={paymentLink}>
                Subscribe, $20 a month
              </a>
              <a className="link" href={oneTimePaymentLink}>
                Buy once, $50
              </a>
            </div>
          ) : (
            <Missing names={["DODO_PAYMENT_LINK", "DODO_ONE_TIME_PAYMENT_LINK"]} />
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

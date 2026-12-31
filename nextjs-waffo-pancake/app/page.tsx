import { ProductLink } from "./product-link";

export default function PricingPage() {
  const missing = [
    "WAFFO_MERCHANT_ID",
    "WAFFO_PRIVATE_KEY",
    "WAFFO_PRODUCT_ID",
    "WAFFO_ONE_TIME_PRODUCT_ID",
  ].filter((name) => !process.env[name]);
  const productLink = process.env.WAFFO_PRODUCT_LINK;
  const oneTimeProductLink = process.env.WAFFO_ONE_TIME_PRODUCT_LINK;

  return (
    <>
      <header>
        <h1>BR Sample Pro</h1>
        <p>$20 a month, or $50 once.</p>
      </header>
      <div className="providers">
        <section data-testid="way-1">
          <h2>Way 1: Checkout from your server</h2>
          <p>
            Your server creates a checkout session with Waffo Pancake’s SDK and passes the stored
            click id as metadata.
          </p>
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
          <h2>Way 2: Product link</h2>
          <p>
            Link to a Waffo Pancake product with the partner’s discount code. Without a discount in
            the program, only way 1 credits the partner.
          </p>
          {productLink && oneTimeProductLink ? (
            <div className="buttons">
              <ProductLink href={productLink}>Subscribe, $20 a month</ProductLink>
              <ProductLink href={oneTimeProductLink}>Buy once, $50</ProductLink>
            </div>
          ) : (
            <Missing names={["WAFFO_PRODUCT_LINK", "WAFFO_ONE_TIME_PRODUCT_LINK"]} />
          )}
          <p className="hint">
            File to look at: <code>app/product-link.tsx</code>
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

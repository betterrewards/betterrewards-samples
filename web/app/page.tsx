import { PaddleCheckout } from "@/components/paddle-checkout";
import { getProviders, type Provider } from "@/lib/providers";

export default function PricingPage() {
  return (
    <>
      <header>
        <h1>BR Sample Pro</h1>
        <p>$20 per month. Pick a payment provider to buy it with a test card.</p>
      </header>
      <ul className="providers">
        {getProviders().map((provider) => (
          <li key={provider.id} data-testid={provider.id}>
            <h2>{provider.name}</h2>
            <div className="actions">
              <Checkout provider={provider} />
            </div>
          </li>
        ))}
      </ul>
      <footer>
        The button opens a checkout this app creates. The link next to it is the provider’s own
        hosted checkout, which needs no code.
      </footer>
    </>
  );
}

function Checkout({ provider: { id, name, missing, link } }: { provider: Provider }) {
  if (missing.length > 0) {
    return (
      <p className="missing">
        Not set up. Add{" "}
        {missing.map((variable, index) => (
          <span key={variable}>
            {index > 0 && " and "}
            <code>{variable}</code>
          </span>
        ))}{" "}
        to <code>.env.local</code>.
      </p>
    );
  }
  if (id === "paddle") {
    return (
      <PaddleCheckout
        token={process.env.PADDLE_CLIENT_TOKEN!}
        priceId={process.env.PADDLE_PRICE_ID!}
      />
    );
  }
  return (
    <>
      <form action={`/api/checkout/${id}`} method="post">
        <button className="buy" aria-label={`Buy with ${name}`}>
          Buy
        </button>
      </form>
      {link.url && (
        <a className="link" href={link.url}>
          {link.label}
        </a>
      )}
    </>
  );
}

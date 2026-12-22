import { BuyButton, PaddleButton } from "./buy";

export default function PricingPage() {
  const missing = ["PADDLE_CLIENT_TOKEN", "PADDLE_PRICE_ID", "PADDLE_ONE_TIME_PRICE_ID"].filter(
    (name) => !process.env[name],
  );
  const token = process.env.PADDLE_CLIENT_TOKEN!;
  const priceId = process.env.PADDLE_PRICE_ID!;
  const oneTimePriceId = process.env.PADDLE_ONE_TIME_PRICE_ID!;

  return (
    <>
      <header>
        <h1>BR Sample Pro</h1>
        <p>$20 a month, or $50 once.</p>
      </header>
      <div className="providers">
        <section data-testid="way-1">
          <h2>Way 1: Paddle.Checkout.open</h2>
          <p>Your code opens Paddle Checkout and passes the stored click id as customData.</p>
          {missing.length > 0 ? (
            <Missing names={missing} />
          ) : (
            <div className="buttons">
              <BuyButton token={token} priceId={priceId} label="Subscribe, $20 a month" />
              <BuyButton token={token} priceId={oneTimePriceId} label="Buy once, $50" />
            </div>
          )}
          <p className="hint">
            File to look at: <code>app/buy.tsx</code>
          </p>
        </section>
        <section data-testid="way-2">
          <h2>Way 2: paddle_button</h2>
          <p>Paddle.js opens this button itself, and the snippet adds the click id when a buyer clicks it.</p>
          {missing.length > 0 ? (
            <Missing names={missing} />
          ) : (
            <div className="buttons">
              <PaddleButton token={token} priceId={priceId} label="Subscribe, $20 a month" />
              <PaddleButton token={token} priceId={oneTimePriceId} label="Buy once, $50" />
            </div>
          )}
          <p className="hint">
            File to look at: <code>app/buy.tsx</code>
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

import { useEffect } from "react";
import { Text } from "react-native";
import { PRODUCTS, useStore, type Plan, type Price } from "../lib/app-store";
import { Button, Row, styles } from "./ui";

/** The price; with a partner discount also the regular one, struck through. */
function PriceText({ price, testID }: { price: Price; testID: string }) {
  return (
    <>
      {price.regular && price.regular !== price.now && (
        <Text testID={`${testID}-regular`} style={styles.regularPrice}>
          {price.regular}
        </Text>
      )}
      <Text testID={testID} style={styles.value}>
        {price.now}
      </Text>
    </>
  );
}

/** Both products with their price and a button. The screens decide what a purchase carries. */
export function Products({ disabled, onBuy }: { disabled: boolean; onBuy: (plan: Plan) => void }) {
  const { prices, result, setResult } = useStore();
  useEffect(() => setResult("none"), [setResult]);
  const cannotBuy = (plan: Plan) =>
    disabled || result === "buying" || /^(loading|missing)/.test(prices[plan].now);
  return (
    <>
      <Row label="subscription">
        <PriceText testID="subscription-price" price={prices.subscription} />
      </Row>
      <Button
        testID="subscribe-button"
        label="Subscribe"
        disabled={cannotBuy("subscription")}
        onPress={() => onBuy("subscription")}
      />
      <Row label="one-time">
        <PriceText testID="one-time-price" price={prices.once} />
      </Row>
      <Button
        testID="buy-once-button"
        label="Buy once"
        disabled={cannotBuy("once")}
        onPress={() => onBuy("once")}
      />
      {Object.values(prices).some((price) => price.now.startsWith("missing")) && (
        <Text style={styles.value}>
          The store did not return {PRODUCTS.subscription.id} or {PRODUCTS.once.id}. See "Set up" in
          the README for the App Store Connect steps.
        </Text>
      )}
      <Row label="purchase">
        <Text testID="purchase-result" style={styles.value} selectable>
          {result}
        </Text>
      </Row>
    </>
  );
}

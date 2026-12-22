import { Text } from "react-native";
import { PRODUCTS, useStore, type Plan } from "../lib/app-store";
import { Button, Row, styles } from "./ui";

/** Both products with their price and a button. The screens decide what a purchase carries. */
export function Products({ disabled, onBuy }: { disabled: boolean; onBuy: (plan: Plan) => void }) {
  const { prices, result } = useStore();
  const cannotBuy = (plan: Plan) =>
    disabled || result === "buying" || /^(loading|missing)/.test(prices[plan]);
  return (
    <>
      <Row label="subscription">
        <Text testID="subscription-price" style={styles.value}>
          {prices.subscription}
        </Text>
      </Row>
      <Button
        testID="subscribe-button"
        label="Subscribe"
        disabled={cannotBuy("subscription")}
        onPress={() => onBuy("subscription")}
      />
      <Row label="one-time">
        <Text testID="one-time-price" style={styles.value}>
          {prices.once}
        </Text>
      </Row>
      <Button
        testID="buy-once-button"
        label="Buy once"
        disabled={cannotBuy("once")}
        onPress={() => onBuy("once")}
      />
      {Object.values(prices).some((price) => price.startsWith("missing")) && (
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

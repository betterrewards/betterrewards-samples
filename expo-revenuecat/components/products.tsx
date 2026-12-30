import { useState } from "react";
import { Text } from "react-native";
import { buyProduct, type Plan } from "../lib/revenuecat";
import { Button, Row, styles } from "./ui";

/** A button for each product. Buying needs nothing from BetterRewards. */
export function Products({ customer }: { customer: string | null }) {
  const [result, setResult] = useState("none");

  async function buy(plan: Plan) {
    setResult("buying");
    try {
      setResult(`ok ${await buyProduct(plan)}`);
    } catch (error) {
      setResult(`error ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return (
    <>
      <Row label="customer">
        <Text testID="revenuecat-customer" style={styles.value} selectable>
          {customer ?? "none"}
        </Text>
      </Row>
      {/* Not before the customer is known: the purchase belongs to it. */}
      <Button
        testID="subscribe-button"
        label="Subscribe"
        disabled={!customer}
        onPress={() => void buy("subscription")}
      />
      <Button
        testID="buy-once-button"
        label="Buy once"
        disabled={!customer}
        onPress={() => void buy("once")}
      />
      <Row label="purchase">
        <Text testID="revenuecat-result" style={styles.value} selectable>
          {result}
        </Text>
      </Row>
    </>
  );
}

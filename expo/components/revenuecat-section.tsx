import { useEffect, useState } from "react";
import { Text } from "react-native";
import Purchases from "react-native-purchases";
import { Button, Row, styles } from "./ui";

const PRODUCT_ID = process.env.EXPO_PUBLIC_REVENUECAT_PRODUCT_ID ?? "monthly";

/** Buys one subscription through RevenueCat. Purchase code needs nothing from BetterRewards. */
export function RevenueCatSection({ userId }: { userId: string | null | undefined }) {
  const [result, setResult] = useState("none");
  const [customer, setCustomer] = useState<string | null>(null);

  // Use the same user id in RevenueCat and in `identify` / `applyCode`: the purchase is then
  // credited even if the referral was entered on another device.
  useEffect(() => {
    if (userId === undefined) return; // not read from storage yet: neither signed in nor out
    let stale = false;
    setCustomer(null);
    setResult("none");
    void (async () => {
      if (userId) await Purchases.logIn(userId);
      else if (!(await Purchases.isAnonymous()) && !stale) await Purchases.logOut();
      const id = await Purchases.getAppUserID();
      if (!stale) setCustomer(id);
    })().catch((error) => !stale && setResult(`error ${error.message}`));
    return () => {
      stale = true;
    };
  }, [userId]);

  async function buy() {
    setResult("buying");
    try {
      const [product] = await Purchases.getProducts([PRODUCT_ID]);
      if (!product) throw new Error(`no product ${PRODUCT_ID}`);
      const purchase = await Purchases.purchaseStoreProduct(product);
      setResult(`ok ${purchase.productIdentifier} ${product.priceString}`);
    } catch (error) {
      setResult(`error ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return (
    <>
      <Text style={styles.section}>RevenueCat</Text>
      <Row label="customer">
        <Text testID="revenuecat-customer" style={styles.value} selectable>
          {customer ?? "none"}
        </Text>
      </Row>
      {/* Not before RevenueCat has switched to this customer: the purchase belongs to it. */}
      <Button
        testID="revenuecat-buy-button"
        label={`Buy ${PRODUCT_ID}`}
        disabled={!customer}
        onPress={() => void buy()}
      />
      <Row label="purchase">
        <Text testID="revenuecat-result" style={styles.value} selectable>
          {result}
        </Text>
      </Row>
    </>
  );
}

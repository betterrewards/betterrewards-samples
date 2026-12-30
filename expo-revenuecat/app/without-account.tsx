import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ScrollView, Text, TextInput } from "react-native";
import { useBetterRewards } from "@betterrewards/expo";
import { Purchases, buyProduct, type Plan } from "../lib/revenuecat";
import { Button, Row, styles } from "../components/ui";

export default function WithoutAccountScreen() {
  const { applyCode, applyCopiedLink, referral } = useBetterRewards();
  const [code, setCode] = useState("");
  const [customer, setCustomer] = useState<string | null>(null);
  // Only because this sample has both screens: someone signed in on the other one is not
  // anonymous. An app without accounts does not need this.
  const [signedInElsewhere, setSignedInElsewhere] = useState(false);
  const [result, setResult] = useState("none");

  useFocusEffect(
    useCallback(() => {
      let stale = false;
      setCustomer(null);
      setSignedInElsewhere(false);
      setResult("none");
      void (async () => {
        if (!(await Purchases.isAnonymous())) {
          if (!stale) setSignedInElsewhere(true);
          return;
        }
        const id = await Purchases.getAppUserID();
        if (stale) return;
        setCustomer(id);
        // iPhone: the partner's link copied on the way to the App Store. Null when there is none.
        const copied = await applyCopiedLink();
        if (!stale && copied && !copied.ok) setCode(copied.code);
      })().catch((error) => !stale && setResult(`error ${error.message}`));
      return () => {
        stale = true;
      };
    }, [applyCopiedLink]),
  );

  async function onApplyCode() {
    // No account to bind to: the provider stores the referral as an attribute
    // of RevenueCat's anonymous customer, and the purchase carries it along.
    const applied = await applyCode(code.trim());
    if (!applied.ok) setResult(`error ${applied.reason}`);
  }

  async function buy(plan: Plan) {
    setResult("buying");
    try {
      setResult(`ok ${await buyProduct(plan)}`);
    } catch (error) {
      setResult(`error ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return (
    // "handled": the button works on the first tap, also while the keyboard is open.
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Without an account</Text>
      <Text style={styles.value}>
        Enter the partner's code on this phone, then buy. The code must be entered
        before buying, on the phone that buys.
      </Text>

      <TextInput
        testID="code-input"
        style={styles.input}
        value={code}
        onChangeText={setCode}
        placeholder="Partner code (e.g. alice)"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {/* Only once the anonymous customer is known: an Apply or Buy before
          that could land on a different customer. */}
      <Button
        testID="apply-code-button"
        label="Apply"
        disabled={!customer}
        onPress={() => void onApplyCode()}
      />
      <Row label="partner">
        <Text testID="referral-partner" style={styles.value}>
          {referral?.partner.name ?? "none"}
        </Text>
      </Row>

      {signedInElsewhere && (
        <Text style={styles.value}>
          You are signed in on the account screen. Sign out there first, then come
          back here to buy without an account.
        </Text>
      )}
      <Row label="customer">
        <Text testID="revenuecat-customer" style={styles.value} selectable>
          {customer ?? "none"}
        </Text>
      </Row>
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
    </ScrollView>
  );
}

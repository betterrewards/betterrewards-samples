import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ScrollView, Text, TextInput } from "react-native";
import * as SecureStore from "expo-secure-store";
import { useBetterRewards } from "@betterrewards/expo";
import { PRODUCT_ID, USER_ID_KEY, useStore } from "../lib/google-play";
import { Button, Row, styles } from "../components/ui";

export default function WithoutAccountScreen() {
  const { applyCode, client, referral } = useBetterRewards();
  const { buy, productText, ready, result, setResult } = useStore();
  const [code, setCode] = useState("");
  const [accountToken, setAccountToken] = useState<string | null>(null);
  // Null until the stored user id has been read. Only because this sample
  // has both screens: someone signed in on the other one is not anonymous,
  // and the SDK still remembers that user. An app without accounts does
  // not need this.
  const [signedInElsewhere, setSignedInElsewhere] = useState<boolean | null>(null);

  const refreshToken = useCallback(async () => {
    setAccountToken(await client.getGooglePlayObfuscatedAccountId().catch(() => null));
  }, [client]);

  useEffect(() => {
    void refreshToken();
  }, [referral, refreshToken]);

  useFocusEffect(
    useCallback(() => {
      let stale = false;
      setAccountToken(null);
      setSignedInElsewhere(null);
      setResult("none");
      void (async () => {
        const stored = await SecureStore.getItemAsync(USER_ID_KEY).catch(() => null);
        if (stale) return;
        setSignedInElsewhere(Boolean(stored));
        if (!stored) await refreshToken();
      })().catch((error) => !stale && setResult(`error ${error.message}`));
      return () => {
        stale = true;
      };
    }, [refreshToken, setResult]),
  );

  async function onApplyCode() {
    // No account to bind to: the stored referral becomes the token below.
    const applied = await applyCode(code.trim());
    if (!applied.ok) setResult(`error ${applied.reason}`);
  }

  async function onBuy() {
    setResult("buying");
    // Right before buying: the referral stored on this phone, as the
    // click id. Without a referral it is null, and the purchase carries
    // no token.
    const token = await client.getGooglePlayObfuscatedAccountId().catch(() => null);
    setAccountToken(token);
    await buy(token);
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
      <Button
        testID="apply-code-button"
        label="Apply"
        disabled={signedInElsewhere !== false}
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
      <Row label="account token">
        <Text testID="account-token" style={styles.value} selectable>
          {accountToken ?? "none"}
        </Text>
      </Row>
      <Row label="product">
        <Text testID="store-product" style={styles.value}>
          {productText}
        </Text>
      </Row>
      {productText.startsWith("missing") && (
        <Text style={styles.value}>
          No product {PRODUCT_ID} came back from the store. See "Set up" in the
          README for the Play Console steps.
        </Text>
      )}
      <Button
        testID="buy-button"
        label={`Buy ${PRODUCT_ID}`}
        disabled={!ready || signedInElsewhere !== false || result === "buying"}
        onPress={() => void onBuy()}
      />
      <Row label="purchase">
        <Text testID="purchase-result" style={styles.value} selectable>
          {result}
        </Text>
      </Row>
    </ScrollView>
  );
}

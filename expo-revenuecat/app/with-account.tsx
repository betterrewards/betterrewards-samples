import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ScrollView, Text, TextInput } from "react-native";
import * as SecureStore from "expo-secure-store";
import { useBetterRewards } from "@betterrewards/expo";
import { Purchases, buyProduct, type Plan } from "../lib/revenuecat";
import { Button, Row, styles } from "../components/ui";

const USER_ID_KEY = "br-sample-revenuecat-user-id";

function randomUuid(): string {
  try {
    const cryptoObject = globalThis.crypto as Crypto | undefined;
    if (cryptoObject && typeof cryptoObject.randomUUID === "function") {
      return cryptoObject.randomUUID();
    }
  } catch {
    // Some Hermes builds expose crypto.randomUUID but throw when called.
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export default function WithAccountScreen() {
  const { applyCode, applyCopiedLink, clearAttribution, identify, referral } = useBetterRewards();
  /** Undefined until it is read from storage, null when signed out. This stands
      in for your own login: in a real app the id comes from your session. */
  const [userId, setUserId] = useState<string | null>();
  const [customer, setCustomer] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [result, setResult] = useState("none");

  // iPhone: the partner's link copied on the way to the App Store. Null when there is none.
  const pickUpCopiedLink = useCallback(
    async (id: string) => {
      const copied = await applyCopiedLink({ userId: id });
      if (copied && !copied.ok) setCode(copied.code);
    },
    [applyCopiedLink],
  );

  // Same user id in RevenueCat and in `identify` / `applyCode`: the purchase is
  // then credited even if the referral was entered on another device.
  useFocusEffect(
    useCallback(() => {
      let stale = false;
      setCustomer(null);
      setResult("none");
      void (async () => {
        // Decide from this read, not from state: the state is undefined until
        // it lands here, and undefined means neither signed in nor out yet.
        const stored = await SecureStore.getItemAsync(USER_ID_KEY).catch(() => null);
        if (stale) return;
        setUserId(stored);
        if (stored) {
          // Restored session: same as sign-in, without the sign-up.
          await Purchases.logIn(stored);
          await identify(stored);
          await pickUpCopiedLink(stored);
        }
        const current = await Purchases.getAppUserID();
        if (!stale) setCustomer(current);
      })().catch((error) => !stale && setResult(`error ${error.message}`));
      return () => {
        stale = true;
      };
    }, [identify, pickUpCopiedLink]),
  );

  async function signIn() {
    // A random id nobody can guess stands in for your login here.
    const id = randomUuid();
    await SecureStore.setItemAsync(USER_ID_KEY, id).catch(() => undefined);
    setUserId(id);
    setCustomer(null);
    setResult("none");
    try {
      await Purchases.logIn(id);
      await identify(id, { signup: true });
      await pickUpCopiedLink(id);
      setCustomer(await Purchases.getAppUserID());
    } catch (error) {
      setResult(`error ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function signOut() {
    await clearAttribution();
    await Purchases.logOut().catch(() => undefined);
    await SecureStore.deleteItemAsync(USER_ID_KEY).catch(() => undefined);
    setUserId(null);
    setCustomer(await Purchases.getAppUserID().catch(() => null));
    setResult("none");
  }

  async function onApplyCode() {
    if (!userId) return;
    const applied = await applyCode(code.trim(), { userId });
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
      <Text style={styles.title}>With an account</Text>
      <Text style={styles.value}>
        Sign in, enter the partner's code, then buy. The code belongs to your
        account, so it still credits the purchase if the code was entered on
        another phone.
      </Text>

      {userId ? (
        <Button
          testID="sign-out-button"
          label="Sign out"
          onPress={() => void signOut()}
        />
      ) : (
        <Button
          testID="sign-in-button"
          label="Sign in"
          disabled={userId === undefined}
          onPress={() => void signIn()}
        />
      )}
      <Row label="user">
        <Text testID="user-id" style={styles.value} selectable>
          {userId ?? "none"}
        </Text>
      </Row>

      <TextInput
        testID="code-input"
        style={styles.input}
        value={code}
        onChangeText={setCode}
        placeholder="Partner code (e.g. bob)"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Button
        testID="apply-code-button"
        label="Apply"
        disabled={!userId}
        onPress={() => void onApplyCode()}
      />
      <Row label="partner">
        <Text testID="referral-partner" style={styles.value}>
          {referral?.partner.name ?? "none"}
        </Text>
      </Row>

      <Row label="customer">
        <Text testID="revenuecat-customer" style={styles.value} selectable>
          {customer ?? "none"}
        </Text>
      </Row>
      {/* Not before RevenueCat has switched to this customer: the purchase
          belongs to it. */}
      <Button
        testID="subscribe-button"
        label="Subscribe"
        disabled={!userId || customer !== userId}
        onPress={() => void buy("subscription")}
      />
      <Button
        testID="buy-once-button"
        label="Buy once"
        disabled={!userId || customer !== userId}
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

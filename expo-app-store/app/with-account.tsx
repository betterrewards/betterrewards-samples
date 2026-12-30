import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ScrollView, Text, TextInput } from "react-native";
import * as SecureStore from "expo-secure-store";
import { useBetterRewards } from "@betterrewards/expo";
import { USER_ID_KEY, useStore, type Plan } from "../lib/app-store";
import { Products } from "../components/products";
import { Button, Row, styles } from "../components/ui";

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
  const { buy, setResult } = useStore();
  /** Undefined until it is read from storage, null when signed out. This stands
      in for your own login: in a real app the id comes from your session. */
  const [userId, setUserId] = useState<string | null>();
  const [code, setCode] = useState("");

  // iPhone: the partner's link copied on the way to the App Store. Null when there is none.
  const pickUpCopiedLink = useCallback(
    async (id: string) => {
      const copied = await applyCopiedLink({ userId: id });
      if (copied && !copied.ok) setCode(copied.code);
    },
    [applyCopiedLink],
  );

  // The same user id goes to identify / applyCode and, as the purchase
  // token, to the store: the purchase is then credited even if the
  // referral was entered on another device.
  useFocusEffect(
    useCallback(() => {
      let stale = false;
      setResult("none");
      void (async () => {
        // Decide from this read, not from state: the state is undefined until
        // it lands here, and undefined means neither signed in nor out yet.
        const stored = await SecureStore.getItemAsync(USER_ID_KEY).catch(() => null);
        if (stale) return;
        setUserId(stored);
        if (stored) {
          // Restored session: same as sign-in, without the sign-up.
          await identify(stored);
          await pickUpCopiedLink(stored);
        }
      })().catch((error) => !stale && setResult(`error ${error.message}`));
      return () => {
        stale = true;
      };
    }, [identify, pickUpCopiedLink, setResult]),
  );

  async function signIn() {
    // A random id nobody can guess stands in for your login here. It is a
    // UUID, which StoreKit requires for the account token below.
    const id = randomUuid();
    await SecureStore.setItemAsync(USER_ID_KEY, id).catch(() => undefined);
    setUserId(id);
    setResult("none");
    try {
      await identify(id, { signup: true });
      await pickUpCopiedLink(id);
    } catch (error) {
      setResult(`error ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function signOut() {
    await clearAttribution();
    await SecureStore.deleteItemAsync(USER_ID_KEY).catch(() => undefined);
    setUserId(null);
    setResult("none");
  }

  async function onApplyCode() {
    if (!userId) return;
    const applied = await applyCode(code.trim(), { userId });
    if (!applied.ok) setResult(`error ${applied.reason}`);
  }

  async function onBuy(plan: Plan) {
    if (!userId) return;
    setResult("buying");
    // The user id itself is the token the purchase carries.
    await buy(plan, userId);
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

      <Row label="account token">
        <Text testID="account-token" style={styles.value} selectable>
          {userId ?? "none"}
        </Text>
      </Row>
      {/* Not before the user id is known: it is the token on the purchase. */}
      <Products disabled={!userId} onBuy={(plan) => void onBuy(plan)} />
    </ScrollView>
  );
}

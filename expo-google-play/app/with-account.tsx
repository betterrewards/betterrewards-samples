import { ScrollView, Text } from "react-native";
import { PartnerCode } from "../components/partner-code";
import { Products } from "../components/products";
import { Button, Row, styles } from "../components/ui";
import { useStore } from "../lib/google-play";
import { useSession } from "../lib/session";

export default function WithAccountScreen() {
  const { user, signIn, signOut } = useSession();
  const { buy } = useStore();

  return (
    // "handled": the buttons work on the first tap, also while the keyboard is open.
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
    >
      <Text style={styles.title}>With an account</Text>
      <Text style={styles.value}>
        Sign in, enter the partner's code, then buy. The code belongs to your account, so it still
        credits the purchase if it was entered on another phone.
      </Text>

      {user ? (
        <Button testID="sign-out-button" label="Sign out" onPress={signOut} />
      ) : (
        <Button
          testID="sign-in-button"
          label="Sign in"
          disabled={user === undefined}
          onPress={signIn}
        />
      )}

      <PartnerCode />

      {/* The user id itself is the token the purchase carries: the same one the provider in
          app/_layout.tsx has. Google Play takes any id up to 64 characters. */}
      <Row label="account token">
        <Text testID="account-token" style={styles.value} selectable>
          {user?.id ?? "none"}
        </Text>
      </Row>
      <Products disabled={!user} onBuy={(plan) => user && void buy(plan, user.id)} />
    </ScrollView>
  );
}

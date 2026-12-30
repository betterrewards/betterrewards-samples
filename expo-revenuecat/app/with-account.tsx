import { ScrollView, Text } from "react-native";
import { PartnerCode } from "../components/partner-code";
import { Products } from "../components/products";
import { Button, Row, styles } from "../components/ui";
import { useCustomer } from "../lib/revenuecat";
import { useSession } from "../lib/session";

export default function WithAccountScreen() {
  const { user, signIn, signOut } = useSession();
  const customer = useCustomer();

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
      <Row label="user">
        <Text testID="user-id" style={styles.value} selectable>
          {user?.id ?? "none"}
        </Text>
      </Row>

      <PartnerCode />
      <Products customer={user && customer === user.id ? customer : null} />
    </ScrollView>
  );
}

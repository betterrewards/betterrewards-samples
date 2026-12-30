import { ScrollView, Text } from "react-native";
import { PartnerCode } from "../components/partner-code";
import { Products } from "../components/products";
import { styles } from "../components/ui";
import { useCustomer } from "../lib/revenuecat";
import { useSession } from "../lib/session";

export default function WithoutAccountScreen() {
  const customer = useCustomer();
  // Only because this sample has both screens: someone signed in on the other one is not anonymous.
  const { user } = useSession();

  return (
    // "handled": the buttons work on the first tap, also while the keyboard is open.
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
    >
      <Text style={styles.title}>Without an account</Text>
      <Text style={styles.value}>
        Enter the partner's code on this phone, then buy. The code must be entered before buying, on
        the phone that buys.
      </Text>

      {user ? (
        <Text style={styles.value}>
          You are signed in on the account screen. Tap "Start over" on the first screen, then come
          back here to buy without an account.
        </Text>
      ) : (
        <PartnerCode />
      )}
      {/* The provider stores the referral as an attribute of RevenueCat's anonymous customer, and
          the purchase carries it along. */}
      <Products customer={user === null ? customer : null} />
    </ScrollView>
  );
}

import { useEffect, useState } from "react";
import { ScrollView, Text } from "react-native";
import { useBetterRewards } from "@betterrewards/expo";
import { PartnerCode } from "../components/partner-code";
import { Products } from "../components/products";
import { Row, styles } from "../components/ui";
import { useStore, type Plan } from "../lib/google-play";
import { useSession } from "../lib/session";

export default function WithoutAccountScreen() {
  const { client, clickId } = useBetterRewards();
  const { buy } = useStore();
  // Only because this sample has both screens: someone signed in on the other one is not anonymous.
  const { user } = useSession();

  async function onBuy(plan: Plan) {
    // Right before buying: the referral stored on this phone, as its click id. Without a
    // referral it is null, and the purchase carries no token.
    await buy(plan, await client.getGooglePlayObfuscatedAccountId());
  }

  // Only to show the token on the screen.
  const [accountToken, setAccountToken] = useState<string | null>(null);
  useEffect(() => {
    void client.getGooglePlayObfuscatedAccountId().then(setAccountToken);
  }, [client, clickId]);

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

      <Row label="account token">
        <Text testID="account-token" style={styles.value} selectable>
          {accountToken ?? "none"}
        </Text>
      </Row>
      <Products disabled={user !== null} onBuy={(plan) => void onBuy(plan)} />
    </ScrollView>
  );
}

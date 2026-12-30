import { Link } from "expo-router";
import { Pressable, ScrollView, Text } from "react-native";
import { StartOver } from "../components/start-over";
import { styles } from "../components/ui";

export default function HomeScreen() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Do your users sign in?</Text>
      <Text style={styles.value}>
        Pick the screen that matches your app. Both sell a subscription and
        a one-time purchase through RevenueCat and credit the partner who sent the
        buyer; they differ only in how the referral reaches the purchase.
      </Text>
      <Link href="/without-account" asChild>
        <Pressable testID="without-account-link" style={styles.button}>
          <Text style={styles.buttonText}>Without an account</Text>
        </Pressable>
      </Link>
      <Link href="/with-account" asChild>
        <Pressable testID="with-account-link" style={styles.button}>
          <Text style={styles.buttonText}>With an account</Text>
        </Pressable>
      </Link>
      <StartOver />
      <Text style={styles.section}>Where to look in the code</Text>
      <Text style={styles.value}>
        {"components/partner-code.tsx — the code field, with usePartnerCode()\n"}
        {"app/without-account.tsx — buying as RevenueCat's anonymous customer\n"}
        {"app/with-account.tsx — buying as your user\n"}
        {"lib/revenuecat.ts — Purchases.configure(), logIn(userId) and buying a product\n"}
        {"app/_layout.tsx — the provider, with the user id and revenueCat={Purchases}"}
      </Text>
    </ScrollView>
  );
}

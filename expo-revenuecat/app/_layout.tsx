import { Stack } from "expo-router";
import { Linking, Text, View } from "react-native";
import { BetterRewardsProvider, type LinkingLike } from "@betterrewards/expo";
import { Purchases, hasRevenueCatKey } from "../lib/revenuecat";
import { styles } from "../components/ui";

// React Native's Linking.getInitialURL() resolves to string | null | undefined,
// while the SDK's LinkingLike expects string | null — adapt it here. The
// methods must call through the RN Linking object (not be detached), because
// RN's addEventListener relies on `this`.
const linking: LinkingLike = {
  getInitialURL: async () => (await Linking.getInitialURL()) ?? null,
  addEventListener: (type, listener) => Linking.addEventListener(type, listener),
};

export default function RootLayout() {
  // Without a key there is nothing to sell through; say so instead of crashing.
  // Copy .env.example to .env.local, set EXPO_PUBLIC_REVENUECAT_API_KEY, restart.
  if (!hasRevenueCatKey) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>RevenueCat is not set up</Text>
        <Text style={styles.value} testID="missing-revenuecat-key">
          Put EXPO_PUBLIC_REVENUECAT_API_KEY in .env.local (see .env.example and the
          README), then restart the app.
        </Text>
      </View>
    );
  }

  // `lib/revenuecat` already called Purchases.configure(), before this mounts.
  return (
    <BetterRewardsProvider linking={linking} revenueCat={Purchases}>
      <Stack screenOptions={{ headerShown: true, title: "BR Sample" }} />
    </BetterRewardsProvider>
  );
}

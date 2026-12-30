import { Stack } from "expo-router";
import { Linking, Text, View } from "react-native";
import { BetterRewardsProvider } from "@betterrewards/expo";
import { styles } from "../components/ui";
import { Purchases, hasRevenueCatKey } from "../lib/revenuecat";
import { SessionProvider, useSession } from "../lib/session";

export default function RootLayout() {
  // Without a key there is nothing to sell through; say so instead of crashing.
  // Copy .env.example to .env.local, set EXPO_PUBLIC_REVENUECAT_API_KEY, restart.
  if (!hasRevenueCatKey) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>RevenueCat is not set up</Text>
        <Text style={styles.value} testID="missing-revenuecat-key">
          Put EXPO_PUBLIC_REVENUECAT_API_KEY in .env.local (see .env.example and the README), then
          restart the app.
        </Text>
      </View>
    );
  }
  return (
    <SessionProvider>
      <App />
    </SessionProvider>
  );
}

function App() {
  const { user } = useSession();
  // `lib/revenuecat` already called Purchases.configure(), before this mounts.
  return (
    // With an account: `userId` is all the SDK needs to bind the referral to the user, and to keep it
    // from counting for the next person on this phone. An app without accounts leaves both out.
    <BetterRewardsProvider
      linking={Linking}
      revenueCat={Purchases}
      userId={user?.id}
      userCreatedAt={user?.createdAt}
    >
      <Stack screenOptions={{ headerShown: true, title: "BR Sample" }} />
    </BetterRewardsProvider>
  );
}

import { Stack } from "expo-router";
import { Linking } from "react-native";
import { BetterRewardsProvider, type LinkingLike } from "@betterrewards/expo";
import { StoreProvider } from "../lib/google-play";

// React Native's Linking.getInitialURL() resolves to string | null | undefined,
// while the SDK's LinkingLike expects string | null — adapt it here. The
// methods must call through the RN Linking object (not be detached), because
// RN's addEventListener relies on `this`.
const linking: LinkingLike = {
  getInitialURL: async () => (await Linking.getInitialURL()) ?? null,
  addEventListener: (type, listener) => Linking.addEventListener(type, listener),
};

export default function RootLayout() {
  // Purchases go through Google Play directly: StoreProvider
  // (lib/google-play.tsx) reports and acknowledges each one.
  return (
    <BetterRewardsProvider linking={linking}>
      <StoreProvider>
        <Stack screenOptions={{ headerShown: true, title: "BR Sample" }} />
      </StoreProvider>
    </BetterRewardsProvider>
  );
}

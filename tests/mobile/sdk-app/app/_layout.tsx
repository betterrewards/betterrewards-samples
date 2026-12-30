import { Stack } from "expo-router";
import { Linking } from "react-native";
import { BetterRewardsProvider } from "@betterrewards/expo";

// Without `userId`: this app calls `identify` and `clearAttribution` itself, to test each step.
export default function RootLayout() {
  return (
    <BetterRewardsProvider linking={Linking}>
      <Stack screenOptions={{ headerShown: true, title: "BR Sample" }} />
    </BetterRewardsProvider>
  );
}

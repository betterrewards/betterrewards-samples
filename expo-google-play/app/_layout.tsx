import { Stack } from "expo-router";
import { Linking } from "react-native";
import { BetterRewardsProvider } from "@betterrewards/expo";
import { StoreProvider } from "../lib/google-play";
import { SessionProvider, useSession } from "../lib/session";

export default function RootLayout() {
  return (
    <SessionProvider>
      <App />
    </SessionProvider>
  );
}

function App() {
  const { user } = useSession();
  return (
    // With an account: `userId` is all the SDK needs to bind the referral to the user, and to keep it
    // from counting for the next person on this phone. An app without accounts leaves both out.
    <BetterRewardsProvider linking={Linking} userId={user?.id} userCreatedAt={user?.createdAt}>
      {/* Purchases go through Google Play directly: this reports and acknowledges each one. */}
      <StoreProvider>
        <Stack screenOptions={{ headerShown: true, title: "BR Sample" }} />
      </StoreProvider>
    </BetterRewardsProvider>
  );
}

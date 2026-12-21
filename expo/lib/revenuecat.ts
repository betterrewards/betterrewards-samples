import { LogBox } from "react-native";
import Purchases from "react-native-purchases";

const apiKey = process.env.EXPO_PUBLIC_REVENUECAT_API_KEY;

// Configure before the provider mounts (this module loads with the root layout), so the referral
// reaches RevenueCat right away.
if (apiKey) {
  // The sample buys a product directly, so RevenueCat's offerings may be empty. The console still
  // shows these; as a banner over the app they would cover its buttons.
  LogBox.ignoreLogs([/Error fetching offerings/, /Using a Test Store API key/]);
  Purchases.configure({ apiKey });
}

/**
 * RevenueCat, when a key is set. `<BetterRewardsProvider revenueCat={…}>` keeps the customer's
 * `betterrewards_referral` attribute in step with the referral, and RevenueCat sends it with every
 * purchase event to the instance. That is the whole integration.
 */
export const revenueCat = apiKey ? Purchases : undefined;

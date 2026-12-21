import { LogBox } from "react-native";
import Purchases from "react-native-purchases";

export const PRODUCT_ID = process.env.EXPO_PUBLIC_REVENUECAT_PRODUCT_ID ?? "monthly";

const apiKey = process.env.EXPO_PUBLIC_REVENUECAT_API_KEY;

/** True when a RevenueCat key is set; without one the app shows a setup screen. */
export const hasRevenueCatKey = Boolean(apiKey);

// Configure before the provider mounts (this module loads with the root layout), so the referral
// reaches RevenueCat right away.
if (apiKey) {
  // The sample buys a product directly, so RevenueCat's offerings may be empty. The console still
  // shows these; as a banner over the app they would cover its buttons.
  LogBox.ignoreLogs([/Error fetching offerings/, /Using a Test Store API key/]);
  Purchases.configure({ apiKey });
}

/**
 * RevenueCat, once configured above. `<BetterRewardsProvider revenueCat={Purchases}>` keeps the
 * customer's `betterrewards_referral` attribute in step with the referral, and RevenueCat sends
 * it with every purchase event to the instance. That is the whole integration.
 */
export { Purchases };

/** Buys the one subscription. Needs nothing from BetterRewards; throws with the failure. */
export async function buySubscription(): Promise<string> {
  const [product] = await Purchases.getProducts([PRODUCT_ID]);
  if (!product) throw new Error(`no product ${PRODUCT_ID}`);
  const purchase = await Purchases.purchaseStoreProduct(product);
  return `${purchase.productIdentifier} ${product.priceString}`;
}

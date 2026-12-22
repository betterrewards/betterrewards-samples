import { LogBox } from "react-native";
import Purchases from "react-native-purchases";

/** What the app sells. RevenueCat looks a product up as one or the other, so it needs the category. */
export const PRODUCTS = {
  subscription: {
    id: process.env.EXPO_PUBLIC_REVENUECAT_PRODUCT_ID ?? "monthly",
    category: Purchases.PRODUCT_CATEGORY.SUBSCRIPTION,
  },
  // Paid once: a non-consumable.
  once: {
    id: process.env.EXPO_PUBLIC_REVENUECAT_ONE_TIME_PRODUCT_ID ?? "lifetime",
    category: Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION,
  },
};

export type Plan = keyof typeof PRODUCTS;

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

/** Buys one of the products. Needs nothing from BetterRewards; throws with the failure. */
export async function buyProduct(plan: Plan): Promise<string> {
  const { id, category } = PRODUCTS[plan];
  const [product] = await Purchases.getProducts([id], category);
  if (!product) throw new Error(`no product ${id}`);
  const purchase = await Purchases.purchaseStoreProduct(product);
  return `${purchase.productIdentifier} ${product.priceString}`;
}

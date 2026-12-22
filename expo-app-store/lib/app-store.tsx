import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  fetchProducts,
  finishTransaction,
  getPendingTransactionsIOS,
  isUserCancelledError,
  requestPurchase,
  useIAP,
  type Product,
  type ProductSubscription,
  type Purchase,
} from "expo-iap";
import { useBetterRewards } from "@betterrewards/expo";

/** What the app sells. The type is the only difference when loading and buying. */
export const PRODUCTS = {
  subscription: {
    id: process.env.EXPO_PUBLIC_APP_STORE_PRODUCT_ID ?? "network.betterrewards.sample.expo.monthly",
    type: "subs",
  },
  // Paid once: a non-consumable in App Store Connect.
  once: {
    id:
      process.env.EXPO_PUBLIC_APP_STORE_ONE_TIME_PRODUCT_ID ??
      "network.betterrewards.sample.expo.lifetime",
    type: "in-app",
  },
} as const;

export type Plan = keyof typeof PRODUCTS;

/** Where with-account.tsx keeps its user; without-account.tsx checks that nobody is signed in. */
export const USER_ID_KEY = "br-sample-app-store-user-id";

type Store = {
  /** Each product's price, "loading", or "missing" and why. */
  prices: Record<Plan, string>;
  /** Opens the store's purchase sheet. `accountToken` tells the instance who referred the buyer. */
  buy: (plan: Plan, accountToken: string | null) => Promise<void>;
  /** none | buying | pending | cancelled | ok <product> <report result> | error <message> */
  result: string;
  setResult: (result: string) => void;
};

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore needs <StoreProvider>");
  return store;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// The store can deliver a purchase twice: when it is made, and in the check at launch.
const handled = new Set<string>();

/** At the root, so a purchase is reported and finished even if its screen is gone by then. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const { clickId, getPurchaseAttribution, reportConversion } = useBetterRewards();
  const [prices, setPrices] = useState<Record<Plan, string>>({
    subscription: "loading",
    once: "loading",
  });
  const [result, setResult] = useState("none");

  // The product to sell: for a subscription with a partner discount, the referral product that
  // carries it. The App Store has no such discount for one-time purchases.
  const loadProduct = useCallback(
    async (plan: Plan) => {
      let sku: string = PRODUCTS[plan].id;
      if (plan === "subscription") {
        const attribution = await getPurchaseAttribution({ productId: sku });
        sku = attribution?.offerId ?? sku;
      }
      const products = await fetchProducts({ skus: [sku], type: PRODUCTS[plan].type });
      const found = (products as (Product | ProductSubscription)[] | null)?.find(
        (item) => item.id === sku,
      );
      if (!found) throw new Error(`no product ${sku}`);
      return found;
    },
    [getPurchaseAttribution],
  );

  const handlePurchase = useCallback(
    async (purchase: Purchase) => {
      // Not paid yet: the store delivers it again once it is.
      if (purchase.purchaseState !== "purchased") return setResult("pending");
      const { transactionId } = purchase;
      if (!transactionId || handled.has(transactionId)) return;
      handled.add(transactionId);
      try {
        // Tells the instance, which checks the purchase with Apple.
        const report = await reportConversion({ transactionId });
        // Also when `report.ok` is false: the buyer has paid. `isConsumable` is true for something
        // people buy again and again, such as credits.
        await finishTransaction({ purchase, isConsumable: false });
        setResult(`ok ${purchase.productId} ${report.ok ? report.result : report.reason}`);
      } catch (error) {
        handled.delete(transactionId);
        setResult(`error ${message(error)}`);
      }
    },
    [reportConversion],
  );

  const { connected } = useIAP({
    onPurchaseSuccess: (purchase) => void handlePurchase(purchase),
    onPurchaseError: (error) =>
      setResult(isUserCancelledError(error) ? "cancelled" : `error ${error.message}`),
    // The store did not answer, so no price will come.
    onError: (error) =>
      setPrices(({ subscription, once }) => {
        const missing = `missing: ${error.message}`;
        return {
          subscription: subscription === "loading" ? missing : subscription,
          once: once === "loading" ? missing : once,
        };
      }),
  });

  // Again when the referral changes, so the screen shows the price this buyer pays.
  useEffect(() => {
    if (!connected) return;
    for (const plan of ["subscription", "once"] as const) {
      const show = (price: string) => setPrices((prices) => ({ ...prices, [plan]: price }));
      loadProduct(plan)
        .then((product) => show(product.displayPrice))
        .catch((error) => show(`missing: ${message(error)}`));
    }
  }, [connected, clickId, loadProduct]);

  // Purchases whose app was closed before they were finished.
  useEffect(() => {
    if (!connected) return;
    void (async () => {
      for (const purchase of await getPendingTransactionsIOS()) await handlePurchase(purchase);
    })().catch((error) => setResult(`error ${message(error)}`));
  }, [connected, handlePurchase]);

  async function buy(plan: Plan, accountToken: string | null) {
    setResult("buying");
    try {
      const { id } = await loadProduct(plan);
      await requestPurchase({
        request: { apple: { sku: id, appAccountToken: accountToken } },
        type: PRODUCTS[plan].type,
      });
      // The purchase arrives in onPurchaseSuccess above.
    } catch (error) {
      setResult(isUserCancelledError(error) ? "cancelled" : `error ${message(error)}`);
    }
  }

  return (
    <StoreContext.Provider value={{ prices, buy, result, setResult }}>{children}</StoreContext.Provider>
  );
}

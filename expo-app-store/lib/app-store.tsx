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
  isEligibleForIntroOfferIOS,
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

/** `now` is what this buyer pays first, "loading", or "missing" and why; `regular` is the price
    without the partner's discount, when there is one. */
export type Price = { now: string; regular?: string };

type Store = {
  prices: Record<Plan, Price>;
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

/** What a new subscriber pays first: the introductory offer's price, or the product's own. */
async function firstPrice(product: Product | ProductSubscription): Promise<string> {
  if (product.type !== "subs" || product.platform !== "ios") return product.displayPrice;
  // A free trial is an introductory offer too; the price to show is the one after it.
  const intro = product.subscriptionOffers?.find((o) => o.type === "introductory" && o.price > 0);
  const group = product.subscriptionGroupIdIOS;
  return intro && group && (await isEligibleForIntroOfferIOS(group))
    ? intro.displayPrice
    : product.displayPrice;
}

// The store can deliver a purchase twice: when it is made, and in the check at launch.
const handled = new Set<string>();

/** At the root, so a purchase is reported and finished even if its screen is gone by then. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const { offerFor, ready, reportPurchases } = useBetterRewards();
  const [prices, setPrices] = useState<Record<Plan, Price>>({
    subscription: { now: "loading" },
    once: { now: "loading" },
  });
  const [result, setResult] = useState("none");

  // The product to sell. For a subscription with a partner discount that is another product, which
  // `offerFor` names; the App Store has no such discount for one-time purchases.
  const loadProduct = useCallback(
    async (plan: Plan) => {
      const { id, type } = PRODUCTS[plan];
      const partnerId = plan === "subscription" ? offerFor({ productId: id })?.productId : undefined;
      const products = (await fetchProducts({
        skus: partnerId ? [id, partnerId] : [id],
        type,
      })) as (Product | ProductSubscription)[] | null;
      const regular = products?.find((item) => item.id === id);
      if (!regular) throw new Error(`no product ${id}`);
      // The store does not sell the partner's product (yet): then the regular one.
      const product = products?.find((item) => item.id === partnerId) ?? regular;
      return { product, regular };
    },
    [offerFor],
  );

  const handlePurchase = useCallback(
    async (purchase: Purchase) => {
      // Not paid yet: the store delivers it again once it is.
      if (purchase.purchaseState !== "purchased") return setResult("pending");
      const { transactionId } = purchase;
      if (!transactionId || handled.has(transactionId)) return;
      handled.add(transactionId);
      try {
        // Tells the instance, which checks the purchase with Apple. Nothing comes back for one it
        // already accepted.
        const [report] = await reportPurchases([purchase]);
        // Also when the report failed: the buyer has paid, and the SDK sends a report without an
        // answer again. `isConsumable` is true for something people buy again and again, such as
        // credits.
        await finishTransaction({ purchase, isConsumable: false });
        setResult(`ok ${purchase.productId} ${report?.result ?? report?.reason ?? "reported before"}`);
      } catch (error) {
        handled.delete(transactionId);
        setResult(`error ${message(error)}`);
      }
    },
    [reportPurchases],
  );

  const { connected } = useIAP({
    onPurchaseSuccess: (purchase) => void handlePurchase(purchase),
    onPurchaseError: (error) =>
      setResult(isUserCancelledError(error) ? "cancelled" : `error ${error.message}`),
    // The store did not answer, so no price will come.
    onError: (error) =>
      setPrices(({ subscription, once }) => {
        const missing = { now: `missing: ${error.message}` };
        return {
          subscription: subscription.now === "loading" ? missing : subscription,
          once: once.now === "loading" ? missing : once,
        };
      }),
  });

  // Once the referral is known (`ready`), so the regular price does not show first, and again when it
  // changes: `loadProduct` follows it.
  useEffect(() => {
    if (!connected || !ready) return;
    let stale = false;
    for (const plan of ["subscription", "once"] as const) {
      const show = (price: Price) =>
        !stale && setPrices((prices) => ({ ...prices, [plan]: price }));
      loadProduct(plan)
        .then(async ({ product, regular }) => {
          const now = await firstPrice(product);
          show(product === regular ? { now } : { now, regular: regular.displayPrice });
        })
        .catch((error) => show({ now: `missing: ${message(error)}` }));
    }
    return () => {
      stale = true;
    };
  }, [connected, ready, loadProduct]);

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
      const { product } = await loadProduct(plan);
      await requestPurchase({
        request: { apple: { sku: product.id, appAccountToken: accountToken } },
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

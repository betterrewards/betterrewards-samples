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
  getAvailablePurchases,
  isUserCancelledError,
  requestPurchase,
  useIAP,
  type Product,
  type ProductSubscription,
  type Purchase,
} from "expo-iap";
import { useBetterRewards } from "@betterrewards/expo";

/** What the app sells. */
export const PRODUCTS = {
  subscription: { id: process.env.EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_ID ?? "monthly", type: "subs" },
  // Paid once: a one-time product in Play Console.
  once: {
    id: process.env.EXPO_PUBLIC_GOOGLE_PLAY_ONE_TIME_PRODUCT_ID ?? "lifetime",
    type: "in-app",
  },
} as const;

export type Plan = keyof typeof PRODUCTS;

/** The subscription's base plan. A one-time product has none. */
export const BASE_PLAN_ID = process.env.EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_ID ?? "monthly";

/** Where with-account.tsx keeps its user; without-account.tsx checks that nobody is signed in. */
export const USER_ID_KEY = "br-sample-google-play-user-id";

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
  const { getPurchaseAttribution, reportConversion } = useBetterRewards();
  const [prices, setPrices] = useState<Record<Plan, string>>({
    subscription: "loading",
    once: "loading",
  });
  const [result, setResult] = useState("none");

  const loadProduct = useCallback(async (plan: Plan) => {
    const { id, type } = PRODUCTS[plan];
    const products = await fetchProducts({ skus: [id], type });
    const found = (products as (Product | ProductSubscription)[] | null)?.find(
      (item) => item.id === id,
    );
    if (!found) throw new Error(`no product ${id}`);
    return found;
  }, []);

  const handlePurchase = useCallback(
    async (purchase: Purchase) => {
      // Not paid yet: the store delivers it again once it is.
      if (purchase.purchaseState !== "purchased") return setResult("pending");
      const { productId, purchaseToken } = purchase;
      if (!purchaseToken || handled.has(purchaseToken)) return;
      handled.add(purchaseToken);
      try {
        // Tells the instance, which checks the purchase with Google.
        const report = await reportConversion({
          purchaseToken,
          productId,
          // Google looks the two up in different places: without this, a one-time purchase is
          // not found and earns nothing.
          purchaseKind: productId === PRODUCTS.once.id ? "one_time" : "subscription",
        });
        // Also when `report.ok` is false: the buyer has paid, and the SDK sends a report that got no
        // answer again at the next launch. Google refunds a purchase that is not acknowledged within
        // three days. `isConsumable` is true for something people buy again and again, such as credits.
        await finishTransaction({ purchase, isConsumable: false });
        setResult(`ok ${purchase.productId} ${report.ok ? report.result : report.reason}`);
      } catch (error) {
        handled.delete(purchaseToken);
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

  useEffect(() => {
    if (!connected) return;
    for (const plan of ["subscription", "once"] as const) {
      const show = (price: string) => setPrices((prices) => ({ ...prices, [plan]: price }));
      loadProduct(plan)
        .then((product) => show(product.displayPrice))
        .catch((error) => show(`missing: ${message(error)}`));
    }
  }, [connected, loadProduct]);

  // Purchases whose app was closed before they were finished.
  useEffect(() => {
    if (!connected) return;
    void (async () => {
      for (const purchase of await getAvailablePurchases()) {
        const acknowledged = "isAcknowledgedAndroid" in purchase && purchase.isAcknowledgedAndroid;
        if (!acknowledged) await handlePurchase(purchase);
      }
    })().catch((error) => setResult(`error ${message(error)}`));
  }, [connected, handlePurchase]);

  async function buySubscription(accountToken: string | null) {
    const { id: sku, type } = PRODUCTS.subscription;
    const attribution = await getPurchaseAttribution({ productId: sku, basePlanId: BASE_PLAN_ID });
    const offers = ((await loadProduct("subscription")).subscriptionOffers ?? []).filter(
      (offer) => offer.basePlanIdAndroid === BASE_PLAN_ID,
    );
    // With a partner discount, the offer that carries it. Otherwise the base plan itself, which
    // expo-iap lists as an offer with the base plan's id.
    const offer =
      offers.find(({ id }) => id === attribution?.offerId) ??
      offers.find(({ id }) => id === BASE_PLAN_ID);
    if (!offer?.offerTokenAndroid) throw new Error(`no base plan ${BASE_PLAN_ID}`);
    await requestPurchase({
      request: {
        google: {
          skus: [sku],
          obfuscatedAccountId: accountToken,
          subscriptionOffers: [{ sku, offerToken: offer.offerTokenAndroid }],
        },
      },
      type,
    });
  }

  async function buyOnce(accountToken: string | null) {
    const { id: sku, type } = PRODUCTS.once;
    await requestPurchase({
      request: { google: { skus: [sku], obfuscatedAccountId: accountToken } },
      type,
    });
  }

  async function buy(plan: Plan, accountToken: string | null) {
    setResult("buying");
    try {
      await (plan === "once" ? buyOnce(accountToken) : buySubscription(accountToken));
      // The purchase arrives in onPurchaseSuccess above.
    } catch (error) {
      setResult(isUserCancelledError(error) ? "cancelled" : `error ${message(error)}`);
    }
  }

  return (
    <StoreContext.Provider value={{ prices, buy, result, setResult }}>{children}</StoreContext.Provider>
  );
}

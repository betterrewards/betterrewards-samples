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
  type ProductSubscription,
  type Purchase,
} from "expo-iap";
import { useBetterRewards } from "@betterrewards/expo";

export const PRODUCT_ID = process.env.EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_ID ?? "monthly";
export const BASE_PLAN_ID = process.env.EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_ID ?? "monthly";

/** Where with-account.tsx keeps its user; without-account.tsx checks that nobody is signed in. */
export const USER_ID_KEY = "br-sample-google-play-user-id";

type Store = {
  /** The store returned the subscription, so it can be bought. */
  ready: boolean;
  /** The subscription's price, "loading", or "missing" and why. */
  productText: string;
  /** Buys the subscription. `accountToken` tells the instance who referred the buyer. */
  buy: (accountToken: string | null) => Promise<void>;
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
  const [product, setProduct] = useState<ProductSubscription | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState("none");

  const loadProduct = useCallback(async () => {
    const products = (await fetchProducts({ skus: [PRODUCT_ID], type: "subs" })) ?? [];
    const found = products.find((item) => item.id === PRODUCT_ID) as ProductSubscription | undefined;
    if (!found) throw new Error(`no product ${PRODUCT_ID}`);
    setProduct(found);
    setProblem(null);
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
        const report = await reportConversion({ purchaseToken, productId });
        // Also when `report.ok` is false: the buyer has paid, and
        // Google refunds a purchase that is not acknowledged within three days.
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
    onError: (error) => setProblem(error.message),
  });

  useEffect(() => {
    if (connected) loadProduct().catch((error) => setProblem(message(error)));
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

  async function buy(accountToken: string | null) {
    setResult("buying");
    try {
      const attribution = await getPurchaseAttribution({
        productId: PRODUCT_ID,
        basePlanId: BASE_PLAN_ID,
      });
      const offers = ((await loadProduct()).subscriptionOffers ?? []).filter(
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
            skus: [PRODUCT_ID],
            obfuscatedAccountId: accountToken,
            subscriptionOffers: [{ sku: PRODUCT_ID, offerToken: offer.offerTokenAndroid }],
          },
        },
        type: "subs",
      });
      // The purchase arrives in onPurchaseSuccess above.
    } catch (error) {
      setResult(isUserCancelledError(error) ? "cancelled" : `error ${message(error)}`);
    }
  }

  const productText = product?.displayPrice ?? (problem ? `missing: ${problem}` : "loading");
  return (
    <StoreContext.Provider value={{ ready: product !== null, productText, buy, result, setResult }}>
      {children}
    </StoreContext.Provider>
  );
}

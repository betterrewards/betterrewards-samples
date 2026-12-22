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
  type ProductSubscription,
  type Purchase,
} from "expo-iap";
import { useBetterRewards } from "@betterrewards/expo";

export const PRODUCT_ID =
  process.env.EXPO_PUBLIC_APP_STORE_PRODUCT_ID ?? "network.betterrewards.sample.expo.monthly";

/** Where with-account.tsx keeps its user; without-account.tsx checks that nobody is signed in. */
export const USER_ID_KEY = "br-sample-app-store-user-id";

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
  const { clickId, getPurchaseAttribution, reportConversion } = useBetterRewards();
  const [product, setProduct] = useState<ProductSubscription | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState("none");

  const loadProduct = useCallback(async (sku: string) => {
    const products = (await fetchProducts({ skus: [sku], type: "subs" })) ?? [];
    const found = products.find((item) => item.id === sku) as ProductSubscription | undefined;
    if (!found) throw new Error(`no product ${sku}`);
    setProduct(found);
    setProblem(null);
    return found;
  }, []);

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
        // Also when `report.ok` is false: the buyer has paid.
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
    onError: (error) => setProblem(error.message),
  });

  // The product to sell: with a partner discount, the referral product that carries it.
  const productToSell = useCallback(async () => {
    const attribution = await getPurchaseAttribution({ productId: PRODUCT_ID });
    return attribution?.offerId ?? PRODUCT_ID;
  }, [getPurchaseAttribution]);

  // Again when the referral changes, so the screen shows the price this buyer pays.
  useEffect(() => {
    if (!connected) return;
    productToSell()
      .then(loadProduct)
      .catch((error) => setProblem(message(error)));
  }, [connected, clickId, productToSell, loadProduct]);

  // Purchases whose app was closed before they were finished.
  useEffect(() => {
    if (!connected) return;
    void (async () => {
      for (const purchase of await getPendingTransactionsIOS()) await handlePurchase(purchase);
    })().catch((error) => setResult(`error ${message(error)}`));
  }, [connected, handlePurchase]);

  async function buy(accountToken: string | null) {
    setResult("buying");
    try {
      const { id } = await loadProduct(await productToSell());
      await requestPurchase({
        request: { apple: { sku: id, appAccountToken: accountToken } },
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

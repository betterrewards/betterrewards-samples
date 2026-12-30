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

/** `now` is what this buyer pays first, "loading", or "missing" and why; `regular` is the price
    without the partner's discount, when there is one. */
export type Price = { now: string; regular?: string };

/** What to buy: a subscription also needs the token of its base plan or offer. */
type Item = { productId: string; offerToken?: string; price: string };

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

async function loadOnce(): Promise<Item> {
  const { id, type } = PRODUCTS.once;
  const products = (await fetchProducts({ skus: [id], type })) as Product[] | null;
  const product = products?.find((item) => item.id === id);
  if (!product) throw new Error(`no product ${id}`);
  return { productId: id, price: product.displayPrice };
}

/** A base plan, or one of its offers. expo-iap lists the base plan itself as an offer with its id. */
async function loadSubscription(
  productId: string,
  basePlanId: string | null,
  offerId: string | null,
): Promise<Item> {
  const { type } = PRODUCTS.subscription;
  const products = (await fetchProducts({ skus: [productId], type })) as
    | ProductSubscription[]
    | null;
  const product = products?.find((item) => item.id === productId);
  if (!product) throw new Error(`no product ${productId}`);
  const offer = product.subscriptionOffers?.find(
    ({ basePlanIdAndroid, id }) =>
      basePlanIdAndroid === basePlanId && id === (offerId ?? basePlanId),
  );
  if (!offer?.offerTokenAndroid) throw new Error(`no offer ${offerId ?? basePlanId}`);
  // The first phase that costs something: an offer can start with a free trial.
  const paid = offer.pricingPhasesAndroid?.pricingPhaseList.find(
    (phase) => phase.priceAmountMicros !== "0",
  );
  return {
    productId,
    offerToken: offer.offerTokenAndroid,
    price: paid?.formattedPrice ?? offer.displayPrice,
  };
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

  const loadItem = useCallback(
    async (plan: Plan): Promise<{ item: Item; regular: Item }> => {
      if (plan === "once") {
        const item = await loadOnce();
        return { item, regular: item };
      }
      const product = { productId: PRODUCTS.subscription.id, basePlanId: BASE_PLAN_ID };
      const regular = await loadSubscription(product.productId, product.basePlanId, null);
      // With a partner discount: an offer on the base plan, or a cheaper base plan or product.
      const partner = offerFor(product);
      const item =
        partner &&
        // The store does not have it (yet): then the regular one.
        (await loadSubscription(partner.productId, partner.basePlanId, partner.offerId).catch(
          () => null,
        ));
      return { item: item ?? regular, regular };
    },
    [offerFor],
  );

  const handlePurchase = useCallback(
    async (purchase: Purchase) => {
      // Not paid yet: the store delivers it again once it is.
      if (purchase.purchaseState !== "purchased") return setResult("pending");
      const { productId, purchaseToken } = purchase;
      if (!purchaseToken || handled.has(purchaseToken)) return;
      handled.add(purchaseToken);
      try {
        // Tells the instance, which checks the purchase with Google. Nothing comes back for one it
        // already accepted.
        const [report] = await reportPurchases([purchase], {
          // Google looks the two up in different places: without this, a one-time purchase is not
          // found and earns nothing.
          purchaseKind: productId === PRODUCTS.once.id ? "one_time" : "subscription",
        });
        // Also when the report failed: the buyer has paid, and the SDK sends a report without an
        // answer again. Google refunds a purchase that is not acknowledged within three days.
        // `isConsumable` is true for something people buy again and again, such as credits.
        await finishTransaction({ purchase, isConsumable: false });
        setResult(`ok ${productId} ${report?.result ?? report?.reason ?? "reported before"}`);
      } catch (error) {
        handled.delete(purchaseToken);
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
  // changes: `loadItem` follows it.
  useEffect(() => {
    if (!connected || !ready) return;
    let stale = false;
    for (const plan of ["subscription", "once"] as const) {
      const show = (price: Price) =>
        !stale && setPrices((prices) => ({ ...prices, [plan]: price }));
      loadItem(plan)
        .then(({ item, regular }) =>
          show(item === regular ? { now: item.price } : { now: item.price, regular: regular.price }),
        )
        .catch((error) => show({ now: `missing: ${message(error)}` }));
    }
    return () => {
      stale = true;
    };
  }, [connected, ready, loadItem]);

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

  async function buy(plan: Plan, accountToken: string | null) {
    setResult("buying");
    try {
      const { productId, offerToken } = (await loadItem(plan)).item;
      await requestPurchase({
        request: {
          google: {
            skus: [productId],
            obfuscatedAccountId: accountToken,
            ...(offerToken ? { subscriptionOffers: [{ sku: productId, offerToken }] } : {}),
          },
        },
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

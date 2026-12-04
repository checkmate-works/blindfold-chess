import { useCallback, useEffect, useReducer, useRef } from "react";
import {
  endConnection,
  ErrorCode,
  fetchProducts,
  finishTransaction,
  initConnection,
  isUserCancelledError,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  type Purchase,
} from "expo-iap";

import {
  canStartSupportPurchase,
  initialSupportPurchaseState,
  supportPurchaseReducer,
  type SupportPurchaseAction,
  type SupportPurchaseState,
} from "./support-purchase-state";
import {
  SUPPORT_PRODUCT_IDS,
  supportAmountOf,
  type SupportProduct,
} from "./support-products";

export type SupportPurchase = SupportPurchaseState & {
  /** Starts buying `id`; does nothing while another purchase is in progress. */
  purchase: (id: string) => void;
  /** Forgets the outcome once the screen has shown it. */
  clearOutcome: () => void;
};

/**
 * The support screen's link to the App Store: connects while the screen is
 * open, fetches the support products, buys one, and finishes the
 * transaction. The only file that imports `expo-iap`.
 *
 * @description
 * - **No server checks the purchase, and no account is tied to it.**
 *   Support unlocks nothing, so a forged purchase gains nothing, and leaving
 *   the check out keeps support free of a server, a database and sign-in: a
 *   guest can support as well. If support ever grants something, the
 *   purchase has to be verified on a server before that is given.
 * - **A purchase is finished as a consumable as soon as it goes through.**
 *   iOS keeps delivering an unfinished transaction again, and there is
 *   nothing to hand over first, so there is no reason to wait. Finishing it
 *   as a consumable also lets the player buy the same amount again.
 * - **A pending purchase is left unfinished.** It waits for approval (Ask to
 *   Buy, a payment the bank has to confirm); iOS delivers it again once it
 *   is approved, and it is finished then.
 * - **A transaction iOS delivers again when the screen opens** (the app quit
 *   between the payment and `finishTransaction`, or the player left the
 *   screen before it arrived) goes through the same steps as one bought
 *   just now.
 * - **The store connection lives only while the screen is mounted**, so the
 *   app does not talk to StoreKit at launch or on any other screen.
 * - **Errors**: the player cancelling the purchase sheet shows nothing; a
 *   deferred payment is reported as pending; anything else as failed. An
 *   error with no purchase in progress is not reported.
 *
 * The talking to the store is drawn directly on `expo-iap`'s functions
 * rather than its `useIAP` hook: the hook cannot tell a connection that
 * failed from one still being made, which the screen needs for its
 * "unavailable" text, and it refreshes owned purchases after each one,
 * which consumables do not need.
 */
export function useSupportPurchase(): SupportPurchase {
  const [state, dispatch] = useReducer(
    supportPurchaseReducer,
    initialSupportPurchaseState,
  );
  // The purchase in progress, read by the store's callbacks. State would be
  // a render behind: a second tap in the same frame must already see the
  // first purchase.
  const purchasingRef = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const send = (action: SupportPurchaseAction) => {
      if (mounted) dispatch(action);
    };

    const settle = async (purchase: Purchase) => {
      // Only support products are sold; anything else is not this screen's
      // to finish.
      if (supportAmountOf(purchase.productId) === null) return;
      purchasingRef.current = null;
      if (purchase.purchaseState === "pending") {
        send({ type: "purchasePending" });
        return;
      }
      try {
        await finishTransaction({ purchase, isConsumable: true });
      } catch {
        // The payment went through; iOS delivers the transaction again on
        // the next visit, and it is finished then.
      }
      send({ type: "purchaseCompleted" });
    };

    const updated = purchaseUpdatedListener((purchase) => {
      void settle(purchase);
    });
    const failed = purchaseErrorListener((error) => {
      if (purchasingRef.current === null) return;
      purchasingRef.current = null;
      send(errorAction(error));
    });

    const load = async () => {
      try {
        if (!(await initConnection())) {
          send({ type: "storeUnavailable" });
          return;
        }
        const products = await fetchProducts({
          skus: [...SUPPORT_PRODUCT_IDS],
          type: "in-app",
        });
        send({
          type: "productsLoaded",
          products: (products ?? []).map(
            ({ id, displayPrice }): SupportProduct => ({ id, displayPrice }),
          ),
        });
      } catch {
        send({ type: "storeUnavailable" });
      }
    };
    void load();

    return () => {
      mounted = false;
      purchasingRef.current = null;
      updated.remove();
      failed.remove();
      endConnection().catch(() => {
        // Nothing to do: the screen is gone either way.
      });
    };
  }, []);

  const purchase = useCallback(
    (id: string) => {
      if (purchasingRef.current !== null) return;
      if (!canStartSupportPurchase(state, id)) return;
      purchasingRef.current = id;
      dispatch({ type: "purchaseStarted", id });
      requestPurchase({
        request: { apple: { sku: id } },
        type: "in-app",
      }).catch((error: unknown) => {
        // The result normally arrives through the listeners; a rejection
        // here means the request never reached the purchase sheet.
        if (purchasingRef.current !== id) return;
        purchasingRef.current = null;
        dispatch(errorAction(error));
      });
    },
    [state],
  );

  const clearOutcome = useCallback(() => {
    dispatch({ type: "outcomeCleared" });
  }, []);

  return { ...state, purchase, clearOutcome };
}

/** The action for a purchase error, by its `expo-iap` error code. */
function errorAction(error: unknown): SupportPurchaseAction {
  if (isUserCancelledError(error)) return { type: "purchaseCancelled" };
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : undefined;
  if (code === ErrorCode.DeferredPayment || code === ErrorCode.Pending) {
    return { type: "purchasePending" };
  }
  return { type: "purchaseFailed" };
}

import { orderSupportProducts, type SupportProduct } from "./support-products";

/**
 * What the support screen can show of the store:
 * - `loading`: connecting to the App Store and fetching the products
 * - `ready`: at least one product came back
 * - `unavailable`: the connection or the fetch failed, or no product came
 *   back (none approved yet, or the device cannot buy)
 */
export type SupportStatus = "loading" | "ready" | "unavailable";

/**
 * The result of a purchase that the screen tells the player about:
 * - `thanks`: the purchase went through
 * - `pending`: it waits for approval (Ask to Buy, or a payment the bank has
 *   to confirm), and completes later without the screen
 * - `failed`: it ended in an error other than the player cancelling
 *
 * Cancelling the purchase sheet has no outcome: closing it is the player's
 * own choice, and a red message for it would read as a failure.
 */
export type SupportOutcome = "thanks" | "pending" | "failed";

export type SupportPurchaseState = {
  status: SupportStatus;
  /** In `SUPPORT_AMOUNTS` order; empty unless `status` is `ready`. */
  products: SupportProduct[];
  /** The product whose purchase is in progress, or null. */
  purchasingId: string | null;
  /** The outcome to show, until the screen clears it. */
  outcome: SupportOutcome | null;
};

export type SupportPurchaseAction =
  | { type: "productsLoaded"; products: readonly SupportProduct[] }
  | { type: "storeUnavailable" }
  | { type: "purchaseStarted"; id: string }
  | { type: "purchaseCompleted" }
  | { type: "purchasePending" }
  | { type: "purchaseFailed" }
  | { type: "purchaseCancelled" }
  | { type: "outcomeCleared" };

export const initialSupportPurchaseState: SupportPurchaseState = {
  status: "loading",
  products: [],
  purchasingId: null,
  outcome: null,
};

/**
 * Whether a purchase of `id` may start now: the products are loaded, `id`
 * is one of them, and no other purchase is in progress. One purchase at a
 * time, so a second tap while the purchase sheet is coming up does not
 * start a second purchase.
 */
export function canStartSupportPurchase(
  state: SupportPurchaseState,
  id: string,
): boolean {
  return (
    state.status === "ready" &&
    state.purchasingId === null &&
    state.products.some((product) => product.id === id)
  );
}

/**
 * The support screen's state transitions, kept free of `expo-iap` so they
 * can be tested without the native store module.
 *
 * Every purchase result ends the purchase in progress. A completed or
 * pending purchase may also arrive with none in progress: iOS delivers a
 * transaction again when it was not finished last time (the app quit
 * between the payment and `finishTransaction`), and it is told the same
 * way as one bought just now.
 */
export function supportPurchaseReducer(
  state: SupportPurchaseState,
  action: SupportPurchaseAction,
): SupportPurchaseState {
  switch (action.type) {
    case "productsLoaded": {
      const products = orderSupportProducts(action.products);
      return products.length > 0
        ? { ...state, status: "ready", products }
        : { ...state, status: "unavailable", products: [] };
    }
    case "storeUnavailable":
      return { ...state, status: "unavailable", products: [] };
    case "purchaseStarted":
      return canStartSupportPurchase(state, action.id)
        ? { ...state, purchasingId: action.id, outcome: null }
        : state;
    case "purchaseCompleted":
      return { ...state, purchasingId: null, outcome: "thanks" };
    case "purchasePending":
      return { ...state, purchasingId: null, outcome: "pending" };
    case "purchaseFailed":
      return { ...state, purchasingId: null, outcome: "failed" };
    case "purchaseCancelled":
      return { ...state, purchasingId: null };
    case "outcomeCleared":
      return { ...state, outcome: null };
  }
}

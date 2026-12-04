import { describe, expect, it } from "vitest";

import {
  canStartSupportPurchase,
  initialSupportPurchaseState,
  supportPurchaseReducer,
  type SupportPurchaseAction,
  type SupportPurchaseState,
} from "./support-purchase-state";
import { supportProductId } from "./support-products";

const ONE = { id: supportProductId(1), displayPrice: "$0.99" };
const FIVE = { id: supportProductId(5), displayPrice: "$4.99" };

function run(...actions: SupportPurchaseAction[]): SupportPurchaseState {
  return actions.reduce(supportPurchaseReducer, initialSupportPurchaseState);
}

const ready = (): SupportPurchaseState =>
  run({ type: "productsLoaded", products: [FIVE, ONE] });

describe("supportPurchaseReducer: loading the products", () => {
  it("starts loading, with nothing to buy and nothing to say", () => {
    expect(initialSupportPurchaseState).toEqual({
      status: "loading",
      products: [],
      purchasingId: null,
      outcome: null,
    });
  });

  it("is ready with the products in amount order once the store returns some", () => {
    const state = ready();

    expect(state.status).toBe("ready");
    expect(state.products).toEqual([ONE, FIVE]);
  });

  it("leaves out products that are not support products", () => {
    const state = run({
      type: "productsLoaded",
      products: [
        { id: "online.blindfoldchess.app.premium", displayPrice: "$3" },
        ONE,
      ],
    });

    expect(state.products).toEqual([ONE]);
  });

  it("is unavailable when the store returns no support product", () => {
    const state = run({
      type: "productsLoaded",
      products: [
        { id: "online.blindfoldchess.app.premium", displayPrice: "$3" },
      ],
    });

    expect(state.status).toBe("unavailable");
    expect(state.products).toEqual([]);
  });

  it("is unavailable when the connection or the fetch fails", () => {
    expect(run({ type: "storeUnavailable" }).status).toBe("unavailable");
  });
});

describe("supportPurchaseReducer: buying", () => {
  it("marks the product being bought", () => {
    const state = supportPurchaseReducer(ready(), {
      type: "purchaseStarted",
      id: ONE.id,
    });

    expect(state.purchasingId).toBe(ONE.id);
  });

  it("does not start a second purchase while one is in progress", () => {
    const buying = supportPurchaseReducer(ready(), {
      type: "purchaseStarted",
      id: ONE.id,
    });

    expect(canStartSupportPurchase(buying, FIVE.id)).toBe(false);
    expect(
      supportPurchaseReducer(buying, { type: "purchaseStarted", id: FIVE.id }),
    ).toBe(buying);
  });

  it("does not start a purchase before the products are loaded, or of an unknown product", () => {
    expect(canStartSupportPurchase(initialSupportPurchaseState, ONE.id)).toBe(
      false,
    );
    expect(canStartSupportPurchase(ready(), supportProductId(500))).toBe(false);
    expect(canStartSupportPurchase(ready(), ONE.id)).toBe(true);
  });

  it("thanks the player when the purchase goes through", () => {
    const state = run(
      { type: "productsLoaded", products: [ONE] },
      { type: "purchaseStarted", id: ONE.id },
      { type: "purchaseCompleted" },
    );

    expect(state.purchasingId).toBeNull();
    expect(state.outcome).toBe("thanks");
  });

  it("says the purchase waits for approval when it is pending", () => {
    const state = run(
      { type: "productsLoaded", products: [ONE] },
      { type: "purchaseStarted", id: ONE.id },
      { type: "purchasePending" },
    );

    expect(state.purchasingId).toBeNull();
    expect(state.outcome).toBe("pending");
  });

  it("says the purchase failed on an error", () => {
    const state = run(
      { type: "productsLoaded", products: [ONE] },
      { type: "purchaseStarted", id: ONE.id },
      { type: "purchaseFailed" },
    );

    expect(state.purchasingId).toBeNull();
    expect(state.outcome).toBe("failed");
  });

  it("says nothing when the player cancels the purchase sheet", () => {
    const state = run(
      { type: "productsLoaded", products: [ONE] },
      { type: "purchaseStarted", id: ONE.id },
      { type: "purchaseCancelled" },
    );

    expect(state.purchasingId).toBeNull();
    expect(state.outcome).toBeNull();
  });

  it("thanks the player for a transaction iOS delivers again, with no purchase in progress", () => {
    const state = run(
      { type: "productsLoaded", products: [ONE] },
      { type: "purchaseCompleted" },
    );

    expect(state.outcome).toBe("thanks");
  });

  it("drops the last outcome when the next purchase starts, and when cleared", () => {
    const thanked = run(
      { type: "productsLoaded", products: [ONE] },
      { type: "purchaseStarted", id: ONE.id },
      { type: "purchaseCompleted" },
    );

    expect(
      supportPurchaseReducer(thanked, { type: "purchaseStarted", id: ONE.id })
        .outcome,
    ).toBeNull();
    expect(
      supportPurchaseReducer(thanked, { type: "outcomeCleared" }).outcome,
    ).toBeNull();
  });
});

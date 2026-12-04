import { describe, expect, it } from "vitest";

import {
  isSupportAvailable,
  orderSupportProducts,
  SUPPORT_AMOUNTS,
  SUPPORT_PRODUCT_IDS,
  supportAmountOf,
  supportProductId,
} from "./support-products";

describe("support product IDs", () => {
  it("are the bundle ID, then support, then the amount", () => {
    expect(supportProductId(1)).toBe("online.blindfoldchess.app.support.1");
    expect(supportProductId(500)).toBe("online.blindfoldchess.app.support.500");
  });

  it("cover the eight amounts from 1 to 500, in ascending order", () => {
    expect(SUPPORT_AMOUNTS).toEqual([1, 5, 10, 20, 50, 100, 200, 500]);
    expect(SUPPORT_PRODUCT_IDS).toEqual(
      SUPPORT_AMOUNTS.map(
        (amount) => `online.blindfoldchess.app.support.${amount}`,
      ),
    );
  });

  it("map back to their amount, and anything else to null", () => {
    expect(supportAmountOf("online.blindfoldchess.app.support.20")).toBe(20);
    expect(supportAmountOf("online.blindfoldchess.app.support.3")).toBeNull();
    expect(supportAmountOf("online.blindfoldchess.app.premium")).toBeNull();
  });
});

describe("orderSupportProducts", () => {
  const product = (amount: number) => ({
    id: `online.blindfoldchess.app.support.${amount}`,
    displayPrice: `$${amount}`,
  });

  it("puts the store's products in ascending amount order", () => {
    const fromStore = [product(100), product(1), product(20), product(5)];

    expect(orderSupportProducts(fromStore).map((p) => p.id)).toEqual([
      supportProductId(1),
      supportProductId(5),
      supportProductId(20),
      supportProductId(100),
    ]);
  });

  it("drops IDs that are not support products", () => {
    const fromStore = [
      product(10),
      { id: "online.blindfoldchess.app.premium", displayPrice: "$3" },
      product(7),
    ];

    expect(orderSupportProducts(fromStore)).toEqual([product(10)]);
  });

  it("returns an empty list when the store returned nothing", () => {
    expect(orderSupportProducts([])).toEqual([]);
  });
});

describe("isSupportAvailable", () => {
  it("is shown on iOS only", () => {
    expect(isSupportAvailable("ios")).toBe(true);
    expect(isSupportAvailable("android")).toBe(false);
    expect(isSupportAvailable("web")).toBe(false);
  });
});

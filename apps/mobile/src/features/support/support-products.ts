/**
 * The App Store products behind the support screen: one consumable in-app
 * purchase per amount, eight in all.
 *
 * @description
 * The app is free, with every feature and no ads, and runs on voluntary
 * support. Support unlocks nothing, so it is sold the way App Store Review
 * Guideline 3.1.1 names for tips: as consumable in-app purchases. The
 * alternatives do not fit:
 * - **Any amount the player types** cannot be sold: the App Store sells only
 *   products registered at a price tier, so the choice is a fixed ladder.
 * - **A link to a payment page on the web** is not allowed inside the app
 *   outside the United States (guideline 3.1.1(a)).
 * - **A monthly auto-renewing subscription** must keep giving something of
 *   value, and one that gives nothing is unlikely to pass review.
 *
 * The amounts name the products, not the prices the player sees. Prices
 * differ per storefront and can be changed in App Store Connect, so the
 * screen shows the localized `displayPrice` StoreKit returns, and neither
 * the code nor the copy writes an amount or a currency.
 *
 * Nothing here imports React or `expo-iap`: the screen and the tests read
 * it, and only `use-support-purchase.ts` talks to the store.
 */

/**
 * The amounts, in the order the screen lists them. Adding one takes a new
 * consumable in App Store Connect with the matching product ID
 * (`supportProductId`) as well as an entry here; until Apple approves it the
 * store does not return it and the screen leaves it out.
 */
export const SUPPORT_AMOUNTS = [1, 5, 10, 20, 50, 100, 200, 500] as const;

export type SupportAmount = (typeof SUPPORT_AMOUNTS)[number];

/** The App Store product ID of one amount. */
export function supportProductId(amount: SupportAmount): string {
  return `online.blindfoldchess.app.support.${amount}`;
}

/** Every support product ID, in `SUPPORT_AMOUNTS` order. */
export const SUPPORT_PRODUCT_IDS: readonly string[] =
  SUPPORT_AMOUNTS.map(supportProductId);

/** A support product as the screen draws it. */
export type SupportProduct = {
  id: string;
  /** The localized price StoreKit returns, such as "¥160" or "$0.99". */
  displayPrice: string;
};

/**
 * The amount a support product ID stands for, or null for an ID that is not
 * one of `SUPPORT_PRODUCT_IDS`.
 */
export function supportAmountOf(id: string): SupportAmount | null {
  const index = SUPPORT_PRODUCT_IDS.indexOf(id);
  return index === -1 ? null : SUPPORT_AMOUNTS[index];
}

/**
 * Puts the products the store returned in `SUPPORT_AMOUNTS` order and drops
 * any ID that is not a support product. The store returns products in no
 * fixed order, and leaves out the ones Apple has not approved yet, so the
 * list can be shorter than `SUPPORT_AMOUNTS`.
 */
export function orderSupportProducts<P extends { id: string }>(
  products: readonly P[],
): P[] {
  return SUPPORT_PRODUCT_IDS.flatMap((id) => {
    const product = products.find((candidate) => candidate.id === id);
    return product ? [product] : [];
  });
}

/**
 * Whether this platform shows support at all — the mypage row and the
 * screen.
 *
 * Only iOS does. The Android app is not released and has no products in
 * Google Play, and the web export exists only to look at layouts, with no
 * store behind it.
 */
export function isSupportAvailable(os: string): boolean {
  return os === "ios";
}

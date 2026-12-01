import AsyncStorage from "@react-native-async-storage/async-storage";
import { afterEach, describe, expect, it } from "vitest";

import {
  SIGN_UP_OFFER_INTERVAL_MS,
  SIGN_UP_OFFER_MAX_SHOWN,
  armSignUpOffer,
  isSignUpOfferDue,
  loadSignUpOfferHistory,
  takeSignUpOffer,
} from "./sign-up-offer";

const NEVER = { shown: 0, lastShownAt: null };

afterEach(async () => {
  takeSignUpOffer();
  await AsyncStorage.clear();
});

describe("isSignUpOfferDue", () => {
  it("is due on a device that has never seen it", () => {
    expect(isSignUpOfferDue(NEVER, 0)).toBe(true);
  });

  it("waits the interval after the last offer", () => {
    const history = { shown: 1, lastShownAt: 1000 };
    expect(
      isSignUpOfferDue(history, 1000 + SIGN_UP_OFFER_INTERVAL_MS - 1),
    ).toBe(false);
    expect(isSignUpOfferDue(history, 1000 + SIGN_UP_OFFER_INTERVAL_MS)).toBe(
      true,
    );
  });

  it("stops once it has been made the maximum number of times", () => {
    expect(
      isSignUpOfferDue(
        { shown: SIGN_UP_OFFER_MAX_SHOWN, lastShownAt: 0 },
        10 * SIGN_UP_OFFER_INTERVAL_MS,
      ),
    ).toBe(false);
  });
});

describe("arming and taking the offer", () => {
  it("is taken once, with the run that armed it", () => {
    armSignUpOffer("game", NEVER, 0);

    expect(takeSignUpOffer(0)).toBe("game");
    expect(takeSignUpOffer(0)).toBeNull();
  });

  it("is not armed when the history allows no offer", () => {
    armSignUpOffer("challenge", { shown: 1, lastShownAt: 0 }, 1);

    expect(takeSignUpOffer(1)).toBeNull();
  });

  it("is gone once the screen that armed it has unmounted", () => {
    const disarm = armSignUpOffer("challenge", NEVER, 0);
    disarm();

    expect(takeSignUpOffer(0)).toBeNull();
  });

  it("keeps a later arming when an earlier screen unmounts", () => {
    const disarmFirst = armSignUpOffer("game", NEVER, 0);
    armSignUpOffer("challenge", NEVER, 0);
    disarmFirst();

    expect(takeSignUpOffer(0)).toBe("challenge");
  });

  it("counts a taken offer in the stored history", async () => {
    armSignUpOffer("game", NEVER, 0);
    takeSignUpOffer(5000);

    await expect
      .poll(() => loadSignUpOfferHistory())
      .toEqual({ shown: 1, lastShownAt: 5000 });
  });
});

describe("loadSignUpOfferHistory", () => {
  it("reads a fresh install as never shown", async () => {
    expect(await loadSignUpOfferHistory()).toEqual(NEVER);
  });

  it("allows no offer for a value it cannot read", async () => {
    await AsyncStorage.setItem("SIGN_UP_OFFER_HISTORY", "{oops");
    expect(await loadSignUpOfferHistory()).toBeNull();
  });
});

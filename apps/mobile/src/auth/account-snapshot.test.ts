import { describe, expect, it } from "vitest";

import type { MobileAccount } from "./account";
import {
  clearAccountSnapshot,
  readAccountSnapshot,
  saveAccountSnapshot,
} from "./account-snapshot";

const account: MobileAccount = {
  userId: "u1",
  email: "player@example.com",
  username: "player",
  banned: false,
  totalExp: 120,
  level: 2,
  highestRank: "4kyu",
};

describe("account snapshot", () => {
  it("gives back the saved account for the same user, without the email", async () => {
    await saveAccountSnapshot(account);
    await expect(readAccountSnapshot("u1")).resolves.toEqual({
      ...account,
      email: null,
    });
  });

  it("never gives one user's account to another", async () => {
    await saveAccountSnapshot(account);
    await expect(readAccountSnapshot("u2")).resolves.toBeUndefined();
  });

  it("is gone once cleared", async () => {
    await saveAccountSnapshot(account);
    await clearAccountSnapshot();
    await expect(readAccountSnapshot("u1")).resolves.toBeUndefined();
  });
});

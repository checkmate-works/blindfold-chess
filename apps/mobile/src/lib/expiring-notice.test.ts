import { describe, expect, it, vi } from "vitest";

import { createExpiringNotice } from "./expiring-notice";

type Notice = { readonly kind: "saved" | "deleted" };

describe("createExpiringNotice", () => {
  it("hands a posted notice to the first taker and nothing to the next", () => {
    const store = createExpiringNotice<Notice>(3000);
    store.post({ kind: "saved" }, 1000);

    expect(store.take(1500)).toEqual({ kind: "saved", postedAt: 1000 });
    expect(store.take(1500)).toBeNull();
  });

  it("drops a notice taken after the claim window", () => {
    const store = createExpiringNotice<Notice>(3000);
    store.post({ kind: "saved" }, 1000);

    expect(store.take(4001)).toBeNull();
    expect(store.get()).toBeNull();
  });

  it("still hands over a notice taken exactly at the end of the window", () => {
    const store = createExpiringNotice<Notice>(3000);
    store.post({ kind: "saved" }, 1000);

    expect(store.take(4000)).toEqual({ kind: "saved", postedAt: 1000 });
  });

  it("replaces a notice not yet taken with a newer one", () => {
    const store = createExpiringNotice<Notice>(3000);
    store.post({ kind: "saved" }, 1000);
    store.post({ kind: "deleted" }, 1200);

    expect(store.get()).toEqual({ kind: "deleted", postedAt: 1200 });
  });

  it("tells subscribers when a notice is posted and when it is taken", () => {
    const store = createExpiringNotice<Notice>(3000);
    const listener = vi.fn();
    store.subscribe(listener);

    store.post({ kind: "saved" }, 1000);
    store.take(1500);

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("does not notify when there is nothing to take", () => {
    const store = createExpiringNotice<Notice>(3000);
    const listener = vi.fn();
    store.subscribe(listener);

    expect(store.take(1000)).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });
});

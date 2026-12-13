import { describe, expect, it, vi } from "vitest";

import { createListeners } from "./listeners";

describe("createListeners", () => {
  it("calls every subscribed listener on notify", () => {
    const listeners = createListeners();
    const first = vi.fn();
    const second = vi.fn();
    listeners.subscribe(first);
    listeners.subscribe(second);

    listeners.notify();

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("stops calling a listener once its unsubscribe function has run", () => {
    const listeners = createListeners();
    const listener = vi.fn();
    const unsubscribe = listeners.subscribe(listener);

    unsubscribe();
    listeners.notify();

    expect(listener).not.toHaveBeenCalled();
  });

  it("drops every listener on clear", () => {
    const listeners = createListeners();
    const listener = vi.fn();
    listeners.subscribe(listener);

    listeners.clear();
    listeners.notify();

    expect(listener).not.toHaveBeenCalled();
  });
});

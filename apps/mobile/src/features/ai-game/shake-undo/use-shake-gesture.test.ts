import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Measurement = { x: number; y: number; z: number; timestamp: number };

const appState = vi.hoisted(() => ({
  currentState: "active" as string,
  handlers: [] as ((status: string) => void)[],
}));

const sensor = vi.hoisted(() => ({
  isAvailableAsync: vi.fn<() => Promise<boolean>>(),
  setUpdateInterval: vi.fn(),
  addListener: vi.fn(),
  remove: vi.fn(),
  listeners: [] as ((measurement: Measurement) => void)[],
}));

vi.mock("react-native", () => ({
  AppState: {
    get currentState() {
      return appState.currentState;
    },
    addEventListener: (_type: string, handler: (status: string) => void) => {
      appState.handlers.push(handler);
      return {
        remove: () => {
          appState.handlers = appState.handlers.filter((h) => h !== handler);
        },
      };
    },
  },
}));

vi.mock("expo-sensors", () => ({
  Accelerometer: {
    isAvailableAsync: sensor.isAvailableAsync,
    setUpdateInterval: sensor.setUpdateInterval,
    addListener: sensor.addListener,
  },
}));

import { useShakeGesture } from "./use-shake-gesture";

/** Lets the `isAvailableAsync` promise settle and the hook subscribe. */
const settle = () => act(async () => {});

const setAppState = (status: string) =>
  act(() => {
    appState.currentState = status;
    for (const handler of [...appState.handlers]) handler(status);
  });

/** Sends samples every 50 ms, swinging about 2.2 g left and right. */
const shakeFor = (durationMs: number) => {
  for (let elapsed = 0, i = 0; elapsed < durationMs; elapsed += 50, i += 1) {
    vi.setSystemTime(Date.now() + 50);
    const x = i % 2 === 0 ? -2 : 2;
    for (const listener of [...sensor.listeners]) {
      listener({ x, y: 0, z: 1, timestamp: 0 });
    }
  }
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(0);
  appState.currentState = "active";
  appState.handlers = [];
  sensor.listeners = [];
  sensor.isAvailableAsync.mockReset().mockResolvedValue(true);
  sensor.setUpdateInterval.mockReset();
  sensor.remove.mockReset();
  sensor.addListener
    .mockReset()
    .mockImplementation((listener: (measurement: Measurement) => void) => {
      sensor.listeners.push(listener);
      return {
        remove: () => {
          sensor.remove();
          sensor.listeners = sensor.listeners.filter((l) => l !== listener);
        },
      };
    });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useShakeGesture", () => {
  it("does not subscribe to the accelerometer while disabled", async () => {
    renderHook(() => useShakeGesture({ enabled: false, onShake: vi.fn() }));
    await settle();
    expect(sensor.addListener).not.toHaveBeenCalled();
  });

  it("subscribes at a 50 ms interval when enabled in the foreground", async () => {
    renderHook(() => useShakeGesture({ enabled: true, onShake: vi.fn() }));
    await settle();
    expect(sensor.setUpdateInterval).toHaveBeenCalledWith(50);
    expect(sensor.listeners).toHaveLength(1);
  });

  it("unsubscribes when it is disabled", async () => {
    const { rerender } = renderHook(
      ({ enabled }) => useShakeGesture({ enabled, onShake: vi.fn() }),
      { initialProps: { enabled: true } },
    );
    await settle();
    expect(sensor.listeners).toHaveLength(1);

    rerender({ enabled: false });
    await settle();
    expect(sensor.remove).toHaveBeenCalledTimes(1);
    expect(sensor.listeners).toHaveLength(0);
  });

  it("unsubscribes when the app goes to the background and subscribes again on return", async () => {
    renderHook(() => useShakeGesture({ enabled: true, onShake: vi.fn() }));
    await settle();
    expect(sensor.listeners).toHaveLength(1);

    setAppState("background");
    await settle();
    expect(sensor.listeners).toHaveLength(0);

    setAppState("active");
    await settle();
    expect(sensor.addListener).toHaveBeenCalledTimes(2);
    expect(sensor.listeners).toHaveLength(1);
  });

  it("does not subscribe while the app starts out inactive", async () => {
    appState.currentState = "inactive";
    renderHook(() => useShakeGesture({ enabled: true, onShake: vi.fn() }));
    await settle();
    expect(sensor.addListener).not.toHaveBeenCalled();
  });

  it("unsubscribes on unmount", async () => {
    const { unmount } = renderHook(() =>
      useShakeGesture({ enabled: true, onShake: vi.fn() }),
    );
    await settle();
    unmount();
    expect(sensor.listeners).toHaveLength(0);
  });

  it("does not subscribe when there is no accelerometer", async () => {
    sensor.isAvailableAsync.mockResolvedValue(false);
    renderHook(() => useShakeGesture({ enabled: true, onShake: vi.fn() }));
    await settle();
    expect(sensor.addListener).not.toHaveBeenCalled();
  });

  it("does not subscribe when asking for the accelerometer fails", async () => {
    sensor.isAvailableAsync.mockRejectedValue(new Error("unavailable"));
    renderHook(() => useShakeGesture({ enabled: true, onShake: vi.fn() }));
    await settle();
    expect(sensor.addListener).not.toHaveBeenCalled();
  });

  it("does not subscribe when disabled before the accelerometer answers", async () => {
    const { rerender } = renderHook(
      ({ enabled }) => useShakeGesture({ enabled, onShake: vi.fn() }),
      { initialProps: { enabled: true } },
    );
    rerender({ enabled: false });
    await settle();
    expect(sensor.addListener).not.toHaveBeenCalled();
  });

  it("calls onShake once for half a second of shaking", async () => {
    const onShake = vi.fn();
    renderHook(() => useShakeGesture({ enabled: true, onShake }));
    await settle();

    shakeFor(500);
    expect(onShake).toHaveBeenCalledTimes(1);
  });

  it("calls the latest onShake it was given", async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = renderHook(
      ({ onShake }) => useShakeGesture({ enabled: true, onShake }),
      { initialProps: { onShake: first } },
    );
    await settle();
    rerender({ onShake: latest });

    shakeFor(500);
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
    expect(sensor.addListener).toHaveBeenCalledTimes(1);
  });

  it("starts judging afresh after a return to the foreground", async () => {
    const onShake = vi.fn();
    renderHook(() => useShakeGesture({ enabled: true, onShake }));
    await settle();

    shakeFor(200);
    setAppState("background");
    await settle();
    setAppState("active");
    await settle();
    shakeFor(150);
    expect(onShake).not.toHaveBeenCalled();
  });
});

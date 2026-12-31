import { describe, expect, it } from "vitest";

import {
  type AccelerationSample,
  INITIAL_SHAKE_STATE,
  type ShakeState,
  stepShake,
} from "./shake-detector";

/** The interval `useShakeGesture` asks the accelerometer for. */
const INTERVAL_MS = 50;

type Vector = { x: number; y: number; z: number };

const REST: Vector = { x: 0, y: 0, z: 1 };
/** About 2.2 g, swinging left and right, as a hand shaking a phone does. */
const SWING_LEFT: Vector = { x: -2, y: 0, z: 1 };
const SWING_RIGHT: Vector = { x: 2, y: 0, z: 1 };

/** Samples every `intervalMs` in `[fromMs, toMs)`, each made by `at`. */
const samplesBetween = (
  fromMs: number,
  toMs: number,
  at: (atMs: number, index: number) => Vector,
  intervalMs = INTERVAL_MS,
): AccelerationSample[] => {
  const samples: AccelerationSample[] = [];
  for (let atMs = fromMs, i = 0; atMs < toMs; atMs += intervalMs, i += 1) {
    samples.push({ ...at(atMs, i), atMs });
  }
  return samples;
};

const resting = (fromMs: number, toMs: number) =>
  samplesBetween(fromMs, toMs, () => REST);

const shaking = (fromMs: number, toMs: number) =>
  samplesBetween(fromMs, toMs, (_, i) =>
    i % 2 === 0 ? SWING_LEFT : SWING_RIGHT,
  );

/** Feeds every sample in order; returns the times a shake was detected. */
const shakeTimes = (samples: AccelerationSample[]): number[] => {
  let state: ShakeState = INITIAL_SHAKE_STATE;
  const times: number[] = [];
  for (const sample of samples) {
    const step = stepShake(state, sample);
    state = step.state;
    if (step.shaken) times.push(sample.atMs);
  }
  return times;
};

const flipped = (samples: AccelerationSample[]): AccelerationSample[] =>
  samples.map(({ x, y, z, atMs }) => ({ x: -x, y: -y, z: -z, atMs }));

describe("stepShake", () => {
  it("detects one shake when the acceleration stays above 1.33 g for half a second", () => {
    expect(shakeTimes(shaking(0, 500))).toHaveLength(1);
  });

  it("never detects a shake from samples 200 ms apart, Android's rate without HIGH_SAMPLING_RATE_SENSORS", () => {
    const hardShake = samplesBetween(0, 5000, () => SWING_LEFT, 200);
    expect(shakeTimes(hardShake)).toEqual([]);
  });

  it("does not detect a shake while the device rests at 1 g", () => {
    expect(shakeTimes(resting(0, 3000))).toEqual([]);
  });

  it("does not count a magnitude of exactly 1.33 g as accelerating", () => {
    const atThreshold = samplesBetween(0, 1000, () => ({
      x: 0,
      y: 0,
      z: 1.33,
    }));
    expect(shakeTimes(atThreshold)).toEqual([]);
  });

  it("does not detect a single jolt of one sample", () => {
    const jolt = [
      ...resting(0, 500),
      { ...SWING_RIGHT, atMs: 500 },
      ...resting(550, 1500),
    ];
    expect(shakeTimes(jolt)).toEqual([]);
  });

  it("does not detect a single jolt of two samples", () => {
    const jolt = [
      ...resting(0, 500),
      ...shaking(500, 600),
      ...resting(600, 1500),
    ];
    expect(shakeTimes(jolt)).toEqual([]);
  });

  it("does not detect two hard samples that arrive before anything else", () => {
    expect(shakeTimes(shaking(0, 100))).toEqual([]);
  });

  it("does not detect another shake within one second of a shake", () => {
    const [first, ...rest] = shakeTimes(shaking(0, 1200));
    expect(first).toBeDefined();
    expect(rest).toEqual([]);
  });

  it("detects a shake that starts one second after the last", () => {
    const times = shakeTimes([
      ...shaking(0, 500),
      ...resting(500, 1300),
      ...shaking(1300, 1800),
    ]);
    expect(times).toHaveLength(2);
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(1000);
  });

  it("detects a shake again once a shake that goes on outlasts the cool-down", () => {
    const times = shakeTimes(shaking(0, 2000));
    expect(times.length).toBeGreaterThanOrEqual(2);
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(1000);
  });

  it("gives the same result with the sign of every axis flipped", () => {
    const streams = [
      shaking(0, 500),
      resting(0, 1000),
      [...resting(0, 500), ...shaking(500, 600), ...resting(600, 1500)],
      [...shaking(0, 500), ...resting(500, 1300), ...shaking(1300, 1800)],
    ];
    for (const stream of streams) {
      expect(shakeTimes(flipped(stream))).toEqual(shakeTimes(stream));
    }
  });

  it("does not change the state it is given", () => {
    let state: ShakeState = INITIAL_SHAKE_STATE;
    for (const sample of shaking(0, 200)) {
      state = stepShake(state, sample).state;
    }
    const before = JSON.stringify(state);
    stepShake(state, { ...SWING_LEFT, atMs: 200 });
    stepShake(state, { ...SWING_RIGHT, atMs: 250 });
    expect(JSON.stringify(state)).toBe(before);
    expect(INITIAL_SHAKE_STATE).toEqual({ samples: [], lastShakeAtMs: null });
  });
});

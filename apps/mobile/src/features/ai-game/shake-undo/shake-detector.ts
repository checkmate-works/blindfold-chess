/**
 * Shake to take back (シェイクで待った): the shake detector.
 *
 * Pure functions that turn a stream of accelerometer samples into "the
 * device was shaken", the same on iOS and Android. The rule is the one of
 * Square's seismic, the shake detector most Android apps use, at its middle
 * sensitivity (13 m/s², about 1.33 g):
 *
 * - a sample is "accelerating" when the magnitude of its acceleration,
 *   `sqrt(x² + y² + z²)`, is above {@link SHAKE_THRESHOLD_G};
 * - the samples of the last {@link SHAKE_WINDOW_MS} are kept, and the device
 *   is shaken when at least {@link SHAKE_MIN_SAMPLES} are kept, they span at
 *   least {@link SHAKE_MIN_SPAN_MS}, and three quarters or more of them are
 *   accelerating;
 * - after a shake the kept samples are dropped and nothing is detected for
 *   {@link SHAKE_COOLDOWN_MS}, so one burst of shaking is one shake.
 *
 * Only the magnitude is read, never an axis: the two platforms report the
 * axes with different signs, and a magnitude is the same either way.
 * `expo-sensors` reports acceleration in g on both platforms, gravity
 * included, so a device at rest reads about 1 g. Walking with the phone or
 * putting it down on a table makes one or two hard samples, not half a
 * second of them, and is not a shake.
 *
 * Time is read only from each sample's `atMs`, never from the clock, so the
 * rule is tested with made-up sample streams.
 */

/** One accelerometer reading, in g, with the time it was received. */
export type AccelerationSample = {
  x: number;
  y: number;
  z: number;
  atMs: number;
};

/**
 * Seismic's middle sensitivity (13 m/s²) in g. Gravity alone is 1 g, so a
 * still device never crosses it; a deliberate shake crosses it on most
 * samples.
 */
export const SHAKE_THRESHOLD_G = 1.33;

/** How far back samples are kept and judged together. */
export const SHAKE_WINDOW_MS = 500;

/**
 * The fewest kept samples that can be judged. With samples every 50 ms a
 * single jolt makes one or two hard samples, never four.
 */
export const SHAKE_MIN_SAMPLES = 4;

/**
 * The shortest span, oldest to newest kept sample, that can be judged: a
 * shake is a quarter of a second of acceleration, not a moment of it.
 */
export const SHAKE_MIN_SPAN_MS = 250;

/**
 * How long after a shake no other is detected, so that the swings that
 * finish one shake do not count as the next.
 */
export const SHAKE_COOLDOWN_MS = 1000;

type KeptSample = { readonly atMs: number; readonly accelerating: boolean };

/** What the detector remembers between samples. Never mutated. */
export type ShakeState = {
  readonly samples: readonly KeptSample[];
  /** When the last shake was detected, or null before the first. */
  readonly lastShakeAtMs: number | null;
};

export const INITIAL_SHAKE_STATE: ShakeState = {
  samples: [],
  lastShakeAtMs: null,
};

const isAccelerating = ({ x, y, z }: AccelerationSample): boolean =>
  Math.sqrt(x * x + y * y + z * z) > SHAKE_THRESHOLD_G;

/**
 * Feeds one sample to the detector. Returns the next state and whether this
 * sample completed a shake. `state` is not changed.
 *
 * Samples that arrive during the cool-down after a shake are not kept: the
 * next shake is built only from samples after it.
 */
export function stepShake(
  state: ShakeState,
  sample: AccelerationSample,
): { state: ShakeState; shaken: boolean } {
  if (
    state.lastShakeAtMs !== null &&
    sample.atMs - state.lastShakeAtMs < SHAKE_COOLDOWN_MS
  ) {
    return { state, shaken: false };
  }

  const samples = [
    ...state.samples.filter(
      (kept) => sample.atMs - kept.atMs <= SHAKE_WINDOW_MS,
    ),
    { atMs: sample.atMs, accelerating: isAccelerating(sample) },
  ];

  const oldest = samples[0];
  const spanMs = oldest ? sample.atMs - oldest.atMs : 0;
  const acceleratingCount = samples.filter((kept) => kept.accelerating).length;
  const shaken =
    samples.length >= SHAKE_MIN_SAMPLES &&
    spanMs >= SHAKE_MIN_SPAN_MS &&
    acceleratingCount * 4 >= samples.length * 3;

  if (shaken) {
    return { state: { samples: [], lastShakeAtMs: sample.atMs }, shaken };
  }
  return { state: { samples, lastShakeAtMs: state.lastShakeAtMs }, shaken };
}

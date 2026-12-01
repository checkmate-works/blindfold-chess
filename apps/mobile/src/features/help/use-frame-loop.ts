import { useEffect, useState } from "react";

/**
 * The frame a help picture is on, looping: frame `i` stands for
 * `durations[i]` milliseconds, then the next, and the last leads back to
 * the first. The sheet mounts only the open page's picture, so the timer
 * runs only while it is looked at.
 */
export function useFrameLoop(durations: readonly number[]): number {
  const [frame, setFrame] = useState(0);
  const ms = durations[frame] ?? 0;
  const count = durations.length;

  useEffect(() => {
    const timer = setTimeout(() => setFrame((frame + 1) % count), ms);
    return () => clearTimeout(timer);
  }, [frame, ms, count]);

  return frame;
}

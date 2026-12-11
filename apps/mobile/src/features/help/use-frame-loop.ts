import { createContext, useContext, useEffect, useState } from "react";

/**
 * Whether the help page a picture is on is the one shown. The help sheet
 * keeps every page mounted so they can be swiped between, and marks all but
 * the shown one false. Outside a sheet a picture counts as shown.
 */
export const HelpPageShownContext = createContext(true);

/**
 * The frame a help picture is on, looping: frame `i` stands for
 * `durations[i]` milliseconds, then the next, and the last leads back to
 * the first.
 *
 * @description
 * The timer runs only while the picture's page is the one shown
 * (`HelpPageShownContext`). Off that page the picture rests on its first
 * frame, so turning to a page starts its picture from the beginning, and a
 * page swiped past does not keep ticking behind the shown one.
 */
export function useFrameLoop(durations: readonly number[]): number {
  const shown = useContext(HelpPageShownContext);
  const [frame, setFrame] = useState(0);
  const ms = durations[frame] ?? 0;
  const count = durations.length;

  useEffect(() => {
    if (!shown) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setFrame(0);
      return;
    }
    const timer = setTimeout(() => setFrame((frame + 1) % count), ms);
    return () => clearTimeout(timer);
  }, [shown, frame, ms, count]);

  return shown ? frame : 0;
}

import { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

/**
 * Applies a setup screen's `name` param to its saved settings, then clears
 * the param. My Records' "Take the Challenge" opens a setup this way on the
 * key the dashboard was filtered by (`orientation`, `piece`).
 *
 * @description
 * - Waits for `isLoaded`: the saved settings are read asynchronously, and
 *   an update made before they arrive would be overwritten by them.
 * - Clears the param once applied, as the practice tab does with `?rank=`.
 *   The setup stays mounted under the screens it opens, and My Records can
 *   return to it with the same value again; a param left in place would not
 *   change, the effect would not run, and a setting the player changed in
 *   between would win over the one just chosen.
 * - A value outside `allowed` is dropped without touching the settings.
 */
export function useSettingParam<T extends string>(
  name: string,
  allowed: readonly T[],
  isLoaded: boolean,
  apply: (value: T) => void,
): void {
  const router = useRouter();
  const value = useLocalSearchParams<Record<string, string | undefined>>()[
    name
  ];

  useEffect(() => {
    if (!isLoaded || value === undefined) return;
    if ((allowed as readonly string[]).includes(value)) apply(value as T);
    router.setParams({ [name]: undefined });
    // `apply` and `allowed` are fresh each render; only a new value or the
    // settings arriving should apply it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, value]);
}

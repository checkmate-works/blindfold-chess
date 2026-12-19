/**
 * Live Region (読み上げ通知)
 *
 * The one path by which a change on screen (a verdict, an error, a status
 * line) is announced to a screen reader on both platforms. Android reads a
 * view marked `accessibilityLiveRegion` whenever its content changes; iOS
 * has no live regions at all, so VoiceOver ignores that prop and has to be
 * told directly through `AccessibilityInfo`. A region that sets only the
 * prop is therefore silent on iOS.
 *
 * The hook returns the props to spread on the region rather than being a
 * wrapping `<LiveRegion>` component, because the regions come in every
 * shape — a `Text`, a `View`, a `Pressable`, a `View` with its own
 * `accessibilityLabel` — and a wrapper would not fit a pressable or a
 * labelled box. Spreading the returned props puts the Android marking and
 * the iOS announcement in together, so neither can be forgotten without the
 * other. Writing a `Platform.OS === "ios"` effect beside each region was
 * the alternative not taken: copied into every region, the next region
 * would forget it again.
 */
import { useEffect, useRef } from "react";
import { AccessibilityInfo, Platform } from "react-native";

/** The props every live region spreads; one object, so it never changes identity. */
const LIVE_REGION_PROPS = { accessibilityLiveRegion: "polite" } as const;

export type LiveRegionOptions = {
  /**
   * Announce `message` on the first render too. Off by default: Android's
   * live region reads changes to its content, not the text it opens with,
   * and on iOS announcing a standing status line ("placing pieces") every
   * time a screen opens would cut into VoiceOver's first reading of that
   * screen. Pass `true` only for a part that is mounted when, and only
   * when, there is something to tell — a form error, a hint row that
   * appears on demand — where the mount is itself the change.
   */
  announceOnMount?: boolean;
  /**
   * Whether VoiceOver queues the announcement behind what it is saying
   * (iOS only). Defaults to `true`: a verdict usually appears right after
   * a button press, while VoiceOver is still reading that button, and a
   * plain `announceForAccessibility` is then sometimes dropped. Pass
   * `false` only when a newer message should replace an older one, such
   * as a countdown whose numbers would otherwise be read late.
   */
  queue?: boolean;
};

/**
 * Makes an element a polite live region and, on iOS, announces `message`
 * each time it changes to a new non-empty text.
 *
 * `message` is the text the region shows, joined in reading order, or
 * `null` while the region is hidden or empty (`null` and `""` are never
 * announced). Call it at the top of the component, before any early return
 * and outside any condition — a region drawn only sometimes passes
 * `useLiveRegion(shown ? text : null)` — and spread the result on the
 * region. Android announces
 * nothing from here: its live region reads the change itself. Web does
 * nothing either.
 */
export function useLiveRegion(
  message: string | null,
  options?: LiveRegionOptions,
): { accessibilityLiveRegion: "polite" } {
  const announceOnMount = options?.announceOnMount === true;
  const queue = options?.queue ?? true;
  // `undefined` until the first effect has run, so the mount can be told
  // apart from a later change back to `null`.
  const previous = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const isMount = previous.current === undefined;
    const changed = previous.current !== message;
    previous.current = message;
    if (Platform.OS !== "ios") return;
    if (message === null || message === "") return;
    if (isMount ? !announceOnMount : !changed) return;
    AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue });
  }, [message, announceOnMount, queue]);

  return LIVE_REGION_PROPS;
}

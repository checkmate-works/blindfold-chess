'use client';

import { useEffect } from 'react';

import { useLatestRef } from '@blindfold-chess/features/common/client';

import { shouldIgnoreKeyEvent } from '@/lib/keyboard-guards';

type Options<K extends string> = {
  /** The characters the keypad takes, matched on `event.key`, the produced character. */
  keys: ReadonlySet<K>;
  onKey: (key: K) => void;
  /** Called on `Backspace`. */
  onBackspace: () => void;
  /**
   * Called on `Enter`, subject to the focus scoping described on the hook.
   * Omit it and Enter is not handled at all. The caller decides whether the
   * answer is submittable: this fires whether or not anything has been typed.
   */
  onEnter?: () => void;
  /**
   * The element holding the on-screen input and its submit button; bounds
   * Enter handling when focus is inside it. Without it, Enter is handled
   * only while nothing is focused.
   */
  containerRef?: React.RefObject<HTMLElement | null>;
  /** Take shifted keystrokes too, for a keypad whose characters need Shift. */
  allowShift?: boolean;
  /**
   * When false, the listener is not attached at all. Toggle this with the
   * same flag that disables the on-screen buttons.
   */
  enabled: boolean;
};

/**
 * Physical-keyboard input for an on-screen keypad: keyboard and mouse are two
 * dispatchers into the same handlers, and the click UI is left untouched.
 *
 * It listens on the window for the given characters, `Backspace` and, when
 * `onEnter` is given, `Enter`. Every other key falls through untouched, so
 * browser shortcuts, Tab, arrow keys, etc. keep working, and nothing fires in
 * the cases `shouldIgnoreKeyEvent` names (modifiers, auto-repeat, a form
 * field in focus, an open modal).
 *
 * `Enter` is scoped further than the other keys: a window-level Enter handler
 * must not steal activation from a tab-focused link or button elsewhere on
 * the page (skip, resign, navigation). It is consumed only when nothing is
 * focused (`event.target` is `<body>`) or focus sits inside `containerRef`.
 * Inside the container `preventDefault()` also suppresses the native click of
 * a focused on-screen button (after a mouse click on the `c` key, Enter
 * submits instead of toggling `c` off again), so the action fires exactly
 * once. Character keys need no such scoping: they trigger no native
 * activation on buttons.
 */
export function useKeypadKeys<K extends string>({
  keys,
  onKey,
  onBackspace,
  onEnter,
  containerRef,
  allowShift = false,
  enabled,
}: Options<K>) {
  // Keep what each render makes anew in a ref, so that the window listener is
  // not re-attached on every render of the caller.
  const latestRef = useLatestRef({ keys, onKey, onBackspace, onEnter });

  useEffect(() => {
    if (!enabled) return;

    const handler = (event: KeyboardEvent) => {
      if (shouldIgnoreKeyEvent(event, { allowShift })) return;

      const { key, target } = event;
      const latest = latestRef.current;
      if ((latest.keys as ReadonlySet<string>).has(key)) {
        event.preventDefault();
        latest.onKey(key as K);
      } else if (key === 'Backspace') {
        event.preventDefault();
        latest.onBackspace();
      } else if (key === 'Enter' && latest.onEnter) {
        const insideContainer =
          target instanceof Node && (containerRef?.current?.contains(target) ?? false);
        if (target !== document.body && !insideContainer) return;
        event.preventDefault();
        latest.onEnter();
      }
    };

    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
    };
    // containerRef is a stable ref object; reading .current inside the
    // handler always sees the latest element.
  }, [enabled, allowShift, latestRef, containerRef]);
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Keyboard,
  useWindowDimensions,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SheetPlacement } from "../../../components/sheet-frame";
import {
  holeFor,
  obscuredFor,
  sameRect,
  type Rect,
  type Size,
} from "./geometry";

/** What the open help page points at; see `useSpotlightRequest`. */
export type SpotlightRequest = {
  targetId: string;
  sheetContentHeight: number;
  /**
   * How the OS placed the sheet (`SheetFrame.placement`): on the bottom
   * edge, or as the iPad's card in the middle of the window. Decides how
   * much of the window the sheet covers (`obscuredFor`).
   */
  sheetPlacement: SheetPlacement;
};

/**
 * A hole ready to draw: where it is, and the size of the area the scrim
 * covers, both in the scrim's own coordinates.
 */
export type Spot = { hole: Rect; window: Size };

type ViewRef = RefObject<ViewInstance | null>;
type ScrollViewRef = RefObject<ScrollViewInstance | null>;

/** A registered target: its view and how it is reached. */
type TargetEntry = {
  ref: ViewRef;
  /** The scroll view the target sits in, scrolled to bring it into view. */
  scrollView?: ScrollViewRef;
  /** The target is in the native header, above the stage. */
  aboveStage: boolean;
};

type Registry = {
  registerTarget: (id: string, entry: TargetEntry) => () => void;
  registerStage: (ref: ViewRef) => () => void;
  targetLaidOut: (id: string) => void;
  stageLaidOut: () => void;
  setRequest: (request: SpotlightRequest | null) => void;
  /** The scrim's own view, measured for the origin of its coordinates. */
  scrimRef: ViewRef;
};

type Measurement = { target: Rect; stage: Rect; scrim: Rect };

/**
 * How many frames the measuring loop waits for the target to come to rest
 * before giving up on the page. About two thirds of a second at 60 Hz:
 * longer than any lift or sheet animation, short enough that a target that
 * never settles falls back to the plain sheet without a long blank wait.
 */
const MAX_MEASURE_FRAMES = 40;

/**
 * How far below the top of its scroll view a target is scrolled to (points):
 * enough for the hole's padding and its ring to stay clear of the header.
 */
const SCROLL_MARGIN = 16;

/** The stable half of the provider: registration, triggers, the request. */
const RegistryContext = createContext<Registry | null>(null);
/** The bottom padding the stage must add. */
const LiftContext = createContext(0);
/** The hole the scrim draws, `null` while there is none. */
export const SpotContext = createContext<Spot | null>(null);

/** The scrim's view, for `SpotlightScrim`; `null` outside the provider. */
export function useScrimRef(): ViewRef | null {
  return useContext(RegistryContext)?.scrimRef ?? null;
}

/**
 * The view registered last among `refs` that is still mounted. A kind of
 * screen can be on the stack twice (a setup pushed over another), and each
 * copy registers under the same id; the one pushed last is the one on top.
 */
function latest(refs: readonly ViewRef[] | undefined): ViewInstance | null {
  if (!refs) return null;
  for (let i = refs.length - 1; i >= 0; i -= 1) {
    const view = refs[i].current;
    if (view) return view;
  }
  return null;
}

/** `latest` for targets: the entry whose view is mounted, with that view. */
function latestTarget(
  entries: readonly TargetEntry[] | undefined,
): (TargetEntry & { view: ViewInstance }) | null {
  if (!entries) return null;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const view = entries[i].ref.current;
    if (view) return { ...entries[i], view };
  }
  return null;
}

/**
 * Scrolls `scrollView` so that `view`, somewhere in its content, sits
 * `SCROLL_MARGIN` below its top (or as near as the content's end allows).
 * `false` when the two cannot be measured against each other.
 *
 * The scroll is not animated. It happens while the hole is hidden, so the
 * jump is not seen as one, and an animated scroll starts a frame or two
 * after `scrollTo`: the measuring loop would read two equal frames before
 * it began, take the target as at rest where it was, and give the page up.
 */
function scrollIntoView(
  view: ViewInstance,
  scrollView: ScrollViewInstance | null,
): Promise<boolean> {
  const content = scrollView?.getInnerViewRef();
  if (!scrollView || !content) return Promise.resolve(false);
  return new Promise((resolve) => {
    view.measureLayout(
      content,
      (_x, y) => {
        scrollView.scrollTo({
          y: Math.max(0, y - SCROLL_MARGIN),
          animated: false,
        });
        resolve(true);
      },
      () => resolve(false),
    );
  });
}

function measure(view: ViewInstance | null): Promise<Rect | null> {
  if (!view) return Promise.resolve(null);
  return new Promise((resolve) => {
    view.measureInWindow((x, y, width, height) =>
      resolve({ x, y, width, height }),
    );
  });
}

function relativeTo(rect: Rect, origin: Rect): Rect {
  return { ...rect, x: rect.x - origin.x, y: rect.y - origin.y };
}

function settled(a: Measurement, b: Measurement): boolean {
  return (
    sameRect(a.target, b.target) &&
    sameRect(a.stage, b.stage) &&
    sameRect(a.scrim, b.scrim)
  );
}

function sameRequest(
  a: SpotlightRequest | null,
  b: SpotlightRequest | null,
): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.targetId === b.targetId &&
    a.sheetContentHeight === b.sheetContentHeight &&
    a.sheetPlacement === b.sheetPlacement
  );
}

/**
 * Holds the help spotlight for the whole app: the views that can be pointed
 * at (targets, by id), the screen that holds them (the stage), the request
 * of the open help page, and from these the stage's lift and the scrim's
 * hole. Mount it once, inside `SafeAreaProvider` and `ThemeProvider`.
 *
 * @description
 * **Lift, not transform.** A target in a screen's footer is always under
 * the help sheet, so while a page points at one, the stage adds a bottom
 * padding as tall as the strip the sheet covers (`lift`, `obscuredFor`:
 * from the window's bottom edge to the sheet's top edge, whether the sheet
 * rests on that edge or is the iPad's card in the middle). That moves the footer above the sheet the way keyboard
 * avoidance does: as layout, so `measureInWindow` reads the target where it
 * is drawn, and a `ScrollView` above it only gets shorter instead of being
 * cut. A `translateY` was rejected: whether a running transform shows up in
 * a measurement depends on the architecture, and the content above would
 * slide under the header.
 *
 * **Measure once at rest.** Every trigger — the request changing (a page
 * turn, the sheet's height or placement), the lift, a target's or the stage's
 * `onLayout`, the window's size, the keyboard showing or hiding — hides the
 * hole and starts measuring again: once per frame, the target, the stage
 * and the scrim itself are measured, and two frames in a row that agree
 * (`sameRect`) place the hole. After `MAX_MEASURE_FRAMES` without that, the
 * page gives up. Not waiting on animation callbacks means the lift's
 * animation, the sheet resizing and a change of text size all go through
 * the same path, and since the hole is hidden while things move rather than
 * moved along with them, it is never seen in a half-measured place.
 * Subtracting the scrim's own window origin from the target and the stage
 * cancels the platforms' different window origins.
 *
 * **A page that cannot be shown falls back to the plain sheet.** When the
 * target is not registered (no screen in sight holds it; a screen out of
 * sight withdraws its registrations, see `useSpotlightTarget`), does not
 * fit between the top of the stage and the top of the sheet (`holeFor`), or
 * never comes to rest, the request is marked and gets neither lift nor hole
 * until its target, sheet height or sheet placement changes, or a target
 * or stage is registered or withdrawn while it is open.
 *
 * **A target in a `ScrollView` is scrolled to once.** A target registered
 * with its `scrollView` that has come to rest outside the band is scrolled
 * to the top of its scroll view (`SCROLL_MARGIN` below it), and the
 * measuring starts over with a fresh frame budget; only if it still does
 * not fit is the page given up. A target already in the band is left where
 * it is, so a page about the top of a screen does not move it. The scroll
 * is not undone when the page turns or the sheet closes: the player is
 * left looking at what was last explained. The stage's lift shortens the
 * scroll view, which is what lets a row near the end of the content be
 * scrolled above the sheet at all.
 *
 * Outside the provider, every hook is inert (`lift` 0, registration
 * ignored), so a screen or a test without it still renders.
 */
export function SpotlightProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [request, setRequestState] = useState<SpotlightRequest | null>(null);
  const [lift, setLift] = useState(0);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [trigger, setTrigger] = useState(0);
  // Counts registrations coming and going while a request is open, so the
  // lift is decided again when a screen leaves or returns under it.
  const [registrations, setRegistrations] = useState(0);
  // The request marked as unshowable. `request` keeps its identity until its
  // target, sheet height or sheet placement changes, so a new request clears
  // the mark.
  const [unshowable, setUnshowable] = useState<SpotlightRequest | null>(null);
  const blocked = request !== null && unshowable === request;

  const targetsRef = useRef(new Map<string, TargetEntry[]>());
  const stagesRef = useRef<ViewRef[]>([]);
  const scrimRef = useRef<ViewInstance | null>(null);
  // The request as the stable callbacks see it, to ignore triggers while
  // nothing is spotlighted.
  const requestRef = useRef<SpotlightRequest | null>(null);
  useEffect(() => {
    requestRef.current = request;
  }, [request]);

  const registry = useMemo<Registry>(() => {
    const bump = () => setTrigger((n) => n + 1);
    // A registration arriving or leaving under an open request: a request
    // given up for want of a target gets another try, and the lift and the
    // hole are worked out again from what is registered now.
    const registrationsChanged = (relevant: boolean) => {
      if (!relevant) return;
      setUnshowable(null);
      setRegistrations((n) => n + 1);
    };
    return {
      registerTarget: (id, entry) => {
        const targets = targetsRef.current;
        targets.set(id, [...(targets.get(id) ?? []), entry]);
        registrationsChanged(requestRef.current?.targetId === id);
        return () => {
          const rest = (targets.get(id) ?? []).filter((e) => e !== entry);
          if (rest.length > 0) targets.set(id, rest);
          else targets.delete(id);
          registrationsChanged(requestRef.current?.targetId === id);
        };
      },
      registerStage: (ref) => {
        stagesRef.current = [...stagesRef.current, ref];
        registrationsChanged(requestRef.current !== null);
        return () => {
          stagesRef.current = stagesRef.current.filter((r) => r !== ref);
          registrationsChanged(requestRef.current !== null);
        };
      },
      targetLaidOut: (id) => {
        if (requestRef.current?.targetId === id) bump();
      },
      stageLaidOut: () => {
        if (requestRef.current) bump();
      },
      setRequest: (next) =>
        setRequestState((prev) => (sameRequest(prev, next) ? prev : next)),
      scrimRef,
    };
  }, []);

  useEffect(() => {
    const retrigger = () => {
      if (requestRef.current) setTrigger((n) => n + 1);
    };
    const shown = Keyboard.addListener("keyboardDidShow", retrigger);
    const hidden = Keyboard.addListener("keyboardDidHide", retrigger);
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  // The lift: the sheet's covered strip while a request can be shown.
  useEffect(() => {
    if (request === null || blocked) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setLift(0);
      return;
    }
    if (latestTarget(targetsRef.current.get(request.targetId)) === null) {
      setUnshowable(request);
      setLift(0);
      return;
    }
    setLift(
      obscuredFor({
        placement: request.sheetPlacement,
        sheetContentHeight: request.sheetContentHeight,
        bottomInset: insets.bottom,
        windowHeight,
      }),
    );
  }, [request, blocked, insets.bottom, windowHeight, registrations]);

  // The hole: hidden on every trigger, placed once the target is at rest.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setSpot(null);
    // A lift of 0 under a showable request means it has not been applied yet.
    if (request === null || blocked || lift === 0) return;

    let cancelled = false;
    let frame = 0;
    let previous: Measurement | null = null;
    let handle = 0;
    let scrolled = false;

    const measureAll = async (): Promise<Measurement | null> => {
      const [target, stage, scrim] = await Promise.all([
        measure(
          latestTarget(targetsRef.current.get(request.targetId))?.view ?? null,
        ),
        measure(latest(stagesRef.current)),
        measure(scrimRef.current),
      ]);
      return target && stage && scrim ? { target, stage, scrim } : null;
    };

    const step = () => {
      handle = requestAnimationFrame(() => {
        void measureAll().then((current) => {
          if (cancelled) return;
          frame += 1;
          if (current && previous && settled(previous, current)) {
            const { scrim } = current;
            const entry = latestTarget(
              targetsRef.current.get(request.targetId),
            );
            const hole = holeFor({
              target: relativeTo(current.target, scrim),
              stage: relativeTo(current.stage, scrim),
              windowWidth: scrim.width,
              windowHeight: scrim.height,
              obscured: lift,
              aboveStage: entry?.aboveStage ?? false,
            });
            if (hole) {
              setSpot({
                hole,
                window: { width: scrim.width, height: scrim.height },
              });
              return;
            }
            if (!scrolled && entry?.scrollView) {
              scrolled = true;
              void scrollIntoView(entry.view, entry.scrollView.current).then(
                (moved) => {
                  if (cancelled) return;
                  if (!moved) {
                    setUnshowable(request);
                    return;
                  }
                  frame = 0;
                  previous = null;
                  step();
                },
              );
              return;
            }
            setUnshowable(request);
            return;
          }
          previous = current;
          if (frame >= MAX_MEASURE_FRAMES) {
            setUnshowable(request);
            return;
          }
          step();
        });
      });
    };
    step();

    return () => {
      cancelled = true;
      cancelAnimationFrame(handle);
    };
  }, [
    request,
    blocked,
    lift,
    trigger,
    registrations,
    windowWidth,
    windowHeight,
  ]);

  return (
    <RegistryContext.Provider value={registry}>
      <LiftContext.Provider value={lift}>
        <SpotContext.Provider value={spot}>{children}</SpotContext.Provider>
      </LiftContext.Provider>
    </RegistryContext.Provider>
  );
}

/** Options shared by `useSpotlightTarget` and `useSpotlightStage`. */
export type SpotlightRegistrationOptions = {
  /**
   * Whether the view is registered at all; `true` when left out. While it
   * is `false` nothing is registered (a registration already made is
   * withdrawn), `onLayout` does nothing and a stage's `lift` is 0. Turning
   * it back on registers again, and a request still open is measured anew.
   */
  enabled?: boolean;
};

/** What `useSpotlightTarget` takes beyond `enabled`. */
export type SpotlightTargetOptions = SpotlightRegistrationOptions & {
  /**
   * The scroll view the target sits in. Given, a target that rests outside
   * the band is scrolled into it before the page gives up (see
   * `SpotlightProvider`).
   */
  scrollView?: ScrollViewRef;
  /**
   * The target is in the native header (a header button), above the stage,
   * where a target in the screen's body would be hidden; see `holeFor`.
   */
  aboveStage?: boolean;
};

/**
 * Registers the view `ref` is attached to as the target `id` while the
 * calling component is mounted and `enabled`. Spread both onto the target
 * view; it must not be flattened away (`collapsable={false}` on a plain
 * `View`; a `Pressable` never is), or it cannot be measured.
 *
 * @description
 * **A screen out of sight must not stay registered.** Ids are shared: every
 * screen built from the same component asks for the same target id, and
 * the provider answers a request with the last registered view that is
 * still mounted. A screen pushed over another leaves the one underneath
 * mounted, so if that one stayed registered, a request made on top — even
 * by a screen that spotlights nothing — would be answered with a view
 * hidden under it, and the scrim would cut a hole over nothing. A screen
 * therefore passes `enabled: false` while it is not focused (and while it
 * does not use the spotlight at all), so that an id nobody on screen holds
 * is simply not registered and its page opens as a plain page.
 */
export function useSpotlightTarget(
  id: string,
  {
    enabled = true,
    scrollView,
    aboveStage = false,
  }: SpotlightTargetOptions = {},
): {
  ref: RefObject<ViewInstance | null>;
  onLayout: () => void;
} {
  const registry = useContext(RegistryContext);
  const ref = useRef<ViewInstance | null>(null);
  useEffect(
    () =>
      enabled
        ? registry?.registerTarget(id, { ref, scrollView, aboveStage })
        : undefined,
    [registry, id, enabled, scrollView, aboveStage],
  );
  const onLayout = useCallback(() => {
    if (enabled) registry?.targetLaidOut(id);
  }, [registry, id, enabled]);
  return { ref, onLayout };
}

/**
 * Registers the screen that holds the targets while the calling component
 * is mounted and `enabled` (see `useSpotlightTarget` for why a screen out
 * of sight passes `false`). `lift` is the bottom padding the screen must
 * add (0 when nothing is spotlighted or the stage is not enabled). Spread
 * `ref` and `onLayout` onto the screen's root view with
 * `collapsable={false}`; the top of that view is the highest a target may
 * sit and still be shown.
 */
export function useSpotlightStage({
  enabled = true,
}: SpotlightRegistrationOptions = {}): {
  ref: RefObject<ViewInstance | null>;
  onLayout: () => void;
  lift: number;
} {
  const registry = useContext(RegistryContext);
  const lift = useContext(LiftContext);
  const ref = useRef<ViewInstance | null>(null);
  useEffect(
    () => (enabled ? registry?.registerStage(ref) : undefined),
    [registry, enabled],
  );
  const onLayout = useCallback(() => {
    if (enabled) registry?.stageLaidOut();
  }, [registry, enabled]);
  return { ref, onLayout, lift: enabled ? lift : 0 };
}

/**
 * What the open help page points at: the target's id, and the height of the
 * sheet's React Native content and how the OS placed the sheet. `null` when the page has no target or the
 * sheet is closed. The request is withdrawn when the caller unmounts.
 */
export function useSpotlightRequest(request: SpotlightRequest | null): void {
  const registry = useContext(RegistryContext);
  const targetId = request?.targetId;
  const sheetContentHeight = request?.sheetContentHeight;
  const sheetPlacement = request?.sheetPlacement;

  useEffect(() => {
    if (!registry) return;
    registry.setRequest(
      targetId === undefined ||
        sheetContentHeight === undefined ||
        sheetPlacement === undefined
        ? null
        : { targetId, sheetContentHeight, sheetPlacement },
    );
  }, [registry, targetId, sheetContentHeight, sheetPlacement]);

  useEffect(() => () => registry?.setRequest(null), [registry]);
}

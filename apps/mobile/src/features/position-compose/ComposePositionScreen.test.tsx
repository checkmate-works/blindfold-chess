import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  emptyPositionDraftPayload,
  type PositionDraftKind,
  type PositionDraftPayload,
} from "@blindfold-chess/features/position-draft";

import type { PositionStart } from "../ai-game/hooks/usePositionStart";
import { ComposePositionScreen } from "./ComposePositionScreen";
import type { ComposeState } from "./compose-session";

type FieldsProps = {
  position: PositionStart;
  flipped: boolean;
  boardOnly: boolean;
};

const seen = vi.hoisted(() => ({
  push: vi.fn(),
  flip: (): void => undefined,
  fields: null as unknown,
}));

vi.mock("react-native", () => ({
  Alert: { alert: vi.fn() },
  Platform: { OS: "ios" },
  ScrollView: ({ children }: { children: ReactNode }) => children,
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: seen.push }),
  useNavigation: () => ({ addListener: () => () => undefined }),
  useLocalSearchParams: () => ({}),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedIn" }),
}));
vi.mock("../../auth/membership", () => ({ mayHaveUsername: () => true }));
vi.mock("../../components", () => ({
  Screen: ({ children }: { children: ReactNode }) => children,
  BottomBar: ({ children }: { children: ReactNode }) => children,
  BottomBarCaption: ({ children }: { children: ReactNode }) => (
    <p data-testid="caption">{children}</p>
  ),
  Button: (p: { onPress: () => void; disabled: boolean; testID: string }) => (
    <button data-testid={p.testID} disabled={p.disabled} onClick={p.onPress} />
  ),
  SkeletonBlock: () => null,
  SkeletonText: () => null,
}));
vi.mock("../../theme", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../theme")>()),
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../../components/ScreenMessage", () => ({
  ScreenMessage: () => null,
}));
vi.mock("./ComposeSignUpOffer", () => ({ ComposeSignUpOffer: () => null }));
vi.mock("./ComposeStatusLine", () => ({ ComposeStatusLine: () => null }));
vi.mock("../../navigation/screen-notice", () => ({
  postScreenNotice: vi.fn(),
}));
vi.mock("../fen/components", () => ({
  useFlipHeaderButton: (flip: () => void) => {
    seen.flip = flip;
  },
}));
vi.mock("../ai-game/components/PositionSetupFields", () => ({
  PositionSetupFields: (props: FieldsProps) => {
    seen.fields = props;
    return null;
  },
}));
vi.mock("./use-compose-session", async () => {
  const { useSyncExternalStore } = await import("react");
  const storeOf = () => {
    let state: ComposeState | null = null;
    const listeners = new Set<() => void>();
    const set = (next: ComposeState) => {
      state = next;
      for (const listener of listeners) listener();
    };
    return {
      set,
      getState: () => state,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      update: (changes: Partial<PositionDraftPayload>) => {
        if (state) set({ ...state, payload: { ...state.payload, ...changes } });
      },
      setFlipped: (flipped: boolean) => {
        if (state) set({ ...state, flipped });
      },
    };
  };
  const composeSessions = { puzzle: storeOf(), memory: storeOf() };
  return {
    composeSessions,
    useComposeConflictAlert: () => undefined,
    useComposeSession: (kind: PositionDraftKind) =>
      useSyncExternalStore(
        composeSessions[kind].subscribe,
        composeSessions[kind].getState,
      ),
  };
});

const { composeSessions } =
  (await import("./use-compose-session")) as unknown as {
    composeSessions: Record<
      PositionDraftKind,
      { set: (state: ComposeState) => void; getState: () => ComposeState }
    >;
  };

const fields = () => seen.fields as FieldsProps;
const caption = () => screen.getByTestId("caption").textContent;
const next = () =>
  screen.getByTestId<HTMLButtonElement>("compose-position-next");
const fenOf = (kind: PositionDraftKind) =>
  composeSessions[kind].getState().payload.fen;

function open(kind: PositionDraftKind, fen: string) {
  composeSessions[kind].set({
    kind,
    payload: { ...emptyPositionDraftPayload(), fen },
    link: null,
    sync: "idle",
    errorCode: null,
    conflict: null,
    references: null,
    flipped: false,
    target: null,
  });
  render(<ComposePositionScreen kind={kind} />);
}

const WHITE_TO_MOVE = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
const BLACK_TO_MOVE = "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1";
const CHECKMATE = "R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1";
/** The side not to move is in check. */
const WRONG_SIDE = "4k3/8/8/8/8/8/8/4RK2 w - - 0 1";

describe("ComposePositionScreen", () => {
  beforeEach(() => {
    seen.push.mockReset();
  });
  afterEach(cleanup);

  it("turns only the view for a puzzle, and goes on to its solution", () => {
    open("puzzle", WHITE_TO_MOVE);
    expect(fields()).toMatchObject({ flipped: false, boardOnly: false });
    act(() => seen.flip());
    expect(fields().flipped).toBe(true);
    expect(fenOf("puzzle")).toBe(WHITE_TO_MOVE);
    fireEvent.click(next());
    expect(seen.push).toHaveBeenCalledWith("/practice/puzzle/compose/solution");
  });

  it("turns the side to move for position memory, and goes on to the details", () => {
    open("memory", WHITE_TO_MOVE);
    expect(fields()).toMatchObject({ flipped: false, boardOnly: true });
    act(() => seen.flip());
    expect(fields().flipped).toBe(true);
    expect(fenOf("memory")).toBe(BLACK_TO_MOVE);
    act(() => seen.flip());
    expect(fenOf("memory")).toBe(WHITE_TO_MOVE);
    fireEvent.click(next());
    expect(seen.push).toHaveBeenCalledWith(
      "/practice/position-memory/compose/details",
    );
  });

  it("opens a position to remember from the side it was left at", () => {
    open("memory", BLACK_TO_MOVE);
    expect(fields().flipped).toBe(true);
  });

  it.each([
    [CHECKMATE, "positionCompose.errors.positionNoMoves"],
    [WRONG_SIDE, "aiGame.starts.position.errors.positionCheckCorrected.black"],
  ])("stops %s for a puzzle only", (fen, message) => {
    open("puzzle", fen);
    expect(caption()).toBe(message);
    expect(next().disabled).toBe(true);
    cleanup();
    open("memory", fen);
    expect(caption()).toBe("aiGame.starts.position.positionValid");
    expect(next().disabled).toBe(false);
  });
});

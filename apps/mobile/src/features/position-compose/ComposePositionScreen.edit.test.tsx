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
} from "@blindfold-chess/features/position-draft";

import type { PositionStart } from "../ai-game/hooks/usePositionStart";
import { ComposePositionScreen } from "./ComposePositionScreen";
import type { ComposeState } from "./compose-session";

type AlertButton = { text: string; onPress?: () => void };

const seen = vi.hoisted(() => ({
  params: {} as { draft?: string; edit?: string },
  alert: vi.fn(),
  notice: vi.fn(),
  position: null as unknown,
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  /** The screen's listener to its own removal. */
  removed: (): void => undefined,
}));

vi.mock("react-native", () => ({
  Alert: { alert: seen.alert },
  Platform: { OS: "ios" },
  ScrollView: ({ children }: { children: ReactNode }) => children,
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("expo-router", () => {
  const navigation = {
    addListener: (_type: string, listener: () => void) => {
      seen.removed = listener;
      return () => undefined;
    },
  };
  return {
    Stack: { Screen: () => null },
    useRouter: () => seen.router,
    useNavigation: () => navigation,
    useLocalSearchParams: () => seen.params,
  };
});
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
  BottomBarCaption: () => null,
  Button: (p: { title: string; onPress: () => void; testID: string }) => (
    <button data-testid={p.testID} onClick={p.onPress}>
      {p.title}
    </button>
  ),
  SkeletonBlock: () => null,
  SkeletonText: () => null,
}));
vi.mock("../../theme", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../theme")>()),
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../../components/ScreenMessage", () => ({
  ScreenMessage: (p: { message: string; testID: string }) => (
    <p data-testid={p.testID}>{p.message}</p>
  ),
}));
vi.mock("./ComposeSignUpOffer", () => ({ ComposeSignUpOffer: () => null }));
vi.mock("./ComposeStatusLine", () => ({ ComposeStatusLine: () => null }));
vi.mock("../../navigation/screen-notice", () => ({
  postScreenNotice: seen.notice,
}));
vi.mock("../fen/components", () => ({ useFlipHeaderButton: () => undefined }));
vi.mock("../ai-game/components/PositionSetupFields", () => ({
  PositionSetupFields: ({ position }: { position: PositionStart }) => {
    seen.position = position;
    return null;
  },
}));
vi.mock("./use-compose-session", async () => {
  const { useSyncExternalStore } = await import("react");
  const { vi } = await import("vitest");
  let state: ComposeState | null = null;
  const listeners = new Set<() => void>();
  const session = {
    set: (next: ComposeState | null) => {
      state = next;
      for (const listener of listeners) listener();
    },
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open: vi.fn(),
    startNew: vi.fn(),
    update: vi.fn(),
    leave: vi.fn(() => "none"),
  };
  return {
    composeSessions: { puzzle: session, memory: session },
    useComposeConflictAlert: () => undefined,
    useComposeSession: () =>
      useSyncExternalStore(session.subscribe, session.getState),
  };
});

const session = (
  (await import("./use-compose-session")) as unknown as {
    composeSessions: Record<
      PositionDraftKind,
      {
        set: (state: ComposeState | null) => void;
        open: ReturnType<typeof vi.fn>;
        startNew: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        leave: ReturnType<typeof vi.fn>;
      }
    >;
  }
).composeSessions.puzzle;

const PUBLISHED = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
const E4 = [{ san: "e4", note: "" }];
/** Not playable from {@link PUBLISHED}. */
const D4 = [{ san: "d4", note: "" }];

const stateOf = (
  target: ComposeState["target"],
  solution = E4,
): ComposeState => ({
  kind: "puzzle",
  payload: { ...emptyPositionDraftPayload(), fen: PUBLISHED, solution },
  link: null,
  sync: "idle",
  errorCode: null,
  conflict: null,
  references: null,
  flipped: false,
  target,
});
const editing = (solution = E4) =>
  stateOf({ positionId: "p1", changed: true }, solution);

const done = () => screen.queryByTestId("compose-position-next");
const press = () =>
  fireEvent.click(screen.getByTestId("compose-position-next"));
const renderScreen = () =>
  act(async () => {
    render(<ComposePositionScreen kind="puzzle" />);
  });

describe("ComposePositionScreen on a published problem", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seen.params = { edit: "p1" };
    session.set(null);
    session.startNew.mockImplementation(async () => {
      session.set(stateOf(null));
    });
  });
  afterEach(cleanup);

  it("shows the position being edited, and Done goes back", async () => {
    session.set(editing());
    await renderScreen();
    expect((seen.position as PositionStart).fen).toBe(PUBLISHED);
    expect(session.update).not.toHaveBeenCalled();
    expect(done()?.textContent).toBe("positionCompose.edit.done");
    press();
    expect(seen.router.back).toHaveBeenCalledOnce();
    expect(seen.router.push).not.toHaveBeenCalled();
    expect(seen.alert).not.toHaveBeenCalled();
  });

  it("asks before a solution that no longer fits is cleared, then leads to it", async () => {
    session.set(editing(D4));
    await renderScreen();
    press();
    expect(seen.router.back).not.toHaveBeenCalled();
    const buttons = seen.alert.mock.calls[0][2] as AlertButton[];
    expect(session.update).not.toHaveBeenCalled();
    act(() => buttons[1].onPress?.());
    expect(session.update).toHaveBeenCalledExactlyOnceWith({ solution: [] });
    expect(seen.router.replace).toHaveBeenCalledExactlyOnceWith(
      "/practice/puzzle/compose/solution",
    );
  });

  it("leaves the session to the screen that opened it", async () => {
    session.set(editing());
    await renderScreen();
    act(() => seen.removed());
    expect(session.leave).not.toHaveBeenCalled();
  });

  it("gives way to the editing screen when the problem is not being edited", async () => {
    await renderScreen();
    expect(seen.router.replace).toHaveBeenCalledExactlyOnceWith({
      pathname: "/practice/puzzle/compose/edit",
      params: { id: "p1" },
    });
    expect(done()).toBeNull();
    expect(session.startNew).not.toHaveBeenCalled();
  });

  it("prefers the published problem to a draft", async () => {
    seen.params = { edit: "p1", draft: "d1" };
    session.set(editing());
    await renderScreen();
    expect(session.open).not.toHaveBeenCalled();
    expect(done()).not.toBeNull();
  });

  it("starts a new problem instead of drawing the one being edited", async () => {
    seen.params = {};
    session.set(editing());
    await renderScreen();
    expect(session.startNew).toHaveBeenCalledOnce();
    expect(done()?.textContent).toBe("common.next");
  });

  it("speaks of a draft when it is a draft that is gone", async () => {
    seen.params = { draft: "d1" };
    session.open.mockResolvedValue("notFound");
    await renderScreen();
    expect(screen.getByTestId("compose-open-failed").textContent).toBe(
      "positionCompose.errors.notFound",
    );
  });
});

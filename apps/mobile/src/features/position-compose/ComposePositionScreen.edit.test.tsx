import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  emptyPositionDraftPayload,
  type PositionDraftKind,
} from "@blindfold-chess/features/position-draft";

import type { PositionStart } from "../ai-game/hooks/usePositionStart";
import { ComposePositionScreen } from "./ComposePositionScreen";
import type { ComposeOpenResult, ComposeState } from "./compose-session";

type AlertButton = { text: string; onPress?: () => void };
type RemovalCallback = (event: { repeat: () => void }) => void;

const seen = vi.hoisted(() => ({
  params: {} as { draft?: string; edit?: string },
  alert: vi.fn(),
  notice: vi.fn(),
  position: null as unknown,
  /** What the last render asked of `usePreventRemove`. */
  prevented: false,
  onPrevented: null as unknown,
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
    useRouter: () => ({ push: vi.fn() }),
    useNavigation: () => navigation,
    useLocalSearchParams: () => seen.params,
    usePreventRemove: (prevented: boolean, callback: RemovalCallback) => {
      seen.prevented = prevented;
      seen.onPrevented = callback;
    },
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
  Button: (p: { testID: string }) => <button data-testid={p.testID} />,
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
    openPublished: vi.fn(),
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
        openPublished: ReturnType<typeof vi.fn>;
        open: ReturnType<typeof vi.fn>;
        startNew: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        leave: ReturnType<typeof vi.fn>;
      }
    >;
  }
).composeSessions.puzzle;

const PUBLISHED = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";

const stateOf = (target: ComposeState["target"]): ComposeState => ({
  kind: "puzzle",
  payload: { ...emptyPositionDraftPayload(), fen: PUBLISHED },
  link: null,
  sync: "idle",
  errorCode: null,
  conflict: null,
  references: null,
  flipped: false,
  target,
});
const editing = (changed: boolean) => stateOf({ positionId: "p1", changed });

const form = () => screen.queryByTestId("compose-position-next");
const renderScreen = () =>
  act(async () => {
    render(<ComposePositionScreen kind="puzzle" />);
  });

/** Tries to leave the screen; returns what would let it go. */
function tryToLeave() {
  const repeat = vi.fn();
  act(() => (seen.onPrevented as RemovalCallback)({ repeat }));
  return repeat;
}

describe("ComposePositionScreen on a published problem", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seen.params = { edit: "p1" };
    seen.prevented = false;
    seen.onPrevented = null;
    session.set(null);
    session.openPublished.mockImplementation(
      async (): Promise<ComposeOpenResult> => {
        session.set(editing(false));
        return "ok";
      },
    );
    session.startNew.mockImplementation(async () => {
      session.set(stateOf(null));
    });
  });
  afterEach(cleanup);

  it("opens the problem and shows its position, unchanged", async () => {
    await renderScreen();
    expect(session.openPublished).toHaveBeenCalledExactlyOnceWith("p1");
    expect(form()).not.toBeNull();
    expect((seen.position as PositionStart).fen).toBe(PUBLISHED);
    expect(session.update).not.toHaveBeenCalled();
  });

  it("prefers the published problem to a draft", async () => {
    seen.params = { edit: "p1", draft: "d1" };
    await renderScreen();
    expect(session.openPublished).toHaveBeenCalledWith("p1");
    expect(session.open).not.toHaveBeenCalled();
  });

  it("goes on with the problem when it is being edited already", async () => {
    session.set(editing(true));
    await renderScreen();
    expect(session.openPublished).not.toHaveBeenCalled();
    expect(form()).not.toBeNull();
  });

  it("starts a new problem instead of drawing the one being edited", async () => {
    seen.params = {};
    session.set(editing(true));
    await renderScreen();
    expect(session.startNew).toHaveBeenCalledOnce();
  });

  it.each([
    ["notFound", "positionCompose.errors.problemNotFound"],
    ["signedOut", "positionCompose.errors.signedOut"],
    ["offline", "positionCompose.errors.offline"],
    ["failed", "positionCompose.errors.generic"],
  ])("says why it could not be opened: %s", async (result, message) => {
    session.openPublished.mockResolvedValue(result);
    await renderScreen();
    expect(screen.getByTestId("compose-open-failed").textContent).toBe(message);
    expect(form()).toBeNull();
  });

  it("still speaks of a draft when it is a draft that is gone", async () => {
    seen.params = { draft: "d1" };
    session.open.mockResolvedValue("notFound");
    await renderScreen();
    expect(screen.getByTestId("compose-open-failed").textContent).toBe(
      "positionCompose.errors.notFound",
    );
  });

  it("lets the author leave without a question or a notice when nothing changed", async () => {
    await renderScreen();
    expect(seen.prevented).toBe(false);
    act(() => seen.removed());
    expect(session.leave).toHaveBeenCalledOnce();
    expect(seen.notice).not.toHaveBeenCalled();
  });

  it("asks before changes are lost, and leaves once they are discarded", async () => {
    await renderScreen();
    act(() => session.set(editing(true)));
    expect(seen.prevented).toBe(true);

    const repeat = tryToLeave();
    expect(repeat).not.toHaveBeenCalled();
    expect(seen.alert).toHaveBeenCalledExactlyOnceWith(
      "positionCompose.edit.discardConfirm.title",
      "positionCompose.edit.discardConfirm.message",
      expect.any(Array),
    );
    const [cancel, discard] = seen.alert.mock.calls[0][2] as AlertButton[];
    expect(cancel).toEqual({ text: "common.cancel", style: "cancel" });
    expect(discard.text).toBe("positionCompose.edit.discardConfirm.confirm");
    act(() => discard.onPress?.());
    expect(repeat).toHaveBeenCalledOnce();
    expect(seen.prevented).toBe(false);
  });

  it("does not ask when the changes were saved just before the screen closes", async () => {
    await renderScreen();
    act(() => session.set(editing(true)));
    // The session is over, and the screen has not been drawn again yet.
    const repeat = vi.fn();
    act(() => {
      session.set(null);
      (seen.onPrevented as RemovalCallback)({ repeat });
    });
    expect(repeat).toHaveBeenCalledOnce();
    expect(seen.alert).not.toHaveBeenCalled();
  });

  it("never holds up leaving a new problem", async () => {
    seen.params = {};
    await renderScreen();
    expect(form()).not.toBeNull();
    expect(seen.prevented).toBe(false);
  });
});

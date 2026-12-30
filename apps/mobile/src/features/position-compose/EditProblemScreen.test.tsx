import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  emptyPositionDraftPayload,
  type PositionDraftKind,
} from "@blindfold-chess/features/position-draft";

import type { ComposeOpenResult, ComposeState } from "./compose-session";
import { EditProblemScreen } from "./EditProblemScreen";

const seen = vi.hoisted(() => ({
  notice: vi.fn(),
  /** The screen's listener to its own removal. */
  removed: (): void => undefined,
}));

vi.mock("react-native", () => ({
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
    useNavigation: () => navigation,
    useLocalSearchParams: () => ({ id: "p1" }),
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
  SkeletonBlock: () => <i data-testid="skeleton" />,
  SkeletonText: () => null,
}));
vi.mock("../../components/ScreenMessage", () => ({
  ScreenMessage: (p: { message: string; testID: string }) => (
    <p data-testid={p.testID}>{p.message}</p>
  ),
}));
vi.mock("./ComposeSignUpOffer", () => ({ ComposeSignUpOffer: () => null }));
vi.mock("./ComposeDetailsScreen", () => ({
  DetailsForm: ({ state }: { state: ComposeState }) => (
    <p data-testid="form">{state.payload.title}</p>
  ),
}));
vi.mock("../../navigation/screen-notice", () => ({
  postScreenNotice: seen.notice,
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
    leave: vi.fn(() => "none"),
  };
  return {
    composeSessions: { puzzle: session, memory: session },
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
        leave: ReturnType<typeof vi.fn>;
      }
    >;
  }
).composeSessions.puzzle;

const editing = (title: string, positionId = "p1"): ComposeState => ({
  kind: "puzzle",
  payload: { ...emptyPositionDraftPayload(), title },
  link: null,
  sync: "idle",
  errorCode: null,
  conflict: null,
  references: null,
  flipped: false,
  target: { positionId, changed: false },
});

const form = () => screen.queryByTestId("form")?.textContent ?? null;
const renderScreen = () =>
  act(async () => {
    render(<EditProblemScreen kind="puzzle" />);
  });

describe("EditProblemScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.set(null);
    session.openPublished.mockImplementation(
      async (): Promise<ComposeOpenResult> => {
        session.set(editing("Published"));
        return "ok";
      },
    );
  });
  afterEach(cleanup);

  it("opens the problem and shows its form", async () => {
    await renderScreen();
    expect(session.openPublished).toHaveBeenCalledExactlyOnceWith("p1");
    expect(form()).toBe("Published");
  });

  it("holds the form's room while the problem is being read", async () => {
    session.openPublished.mockReturnValue(new Promise(() => undefined));
    await renderScreen();
    expect(screen.queryAllByTestId("skeleton")).not.toHaveLength(0);
  });

  it("goes on with the problem when it is being edited already", async () => {
    session.set(editing("Changed"));
    await renderScreen();
    expect(session.openPublished).not.toHaveBeenCalled();
    expect(form()).toBe("Changed");
  });

  it("opens its own problem instead of drawing another one being edited", async () => {
    session.set(editing("Another", "p2"));
    await renderScreen();
    expect(session.openPublished).toHaveBeenCalledExactlyOnceWith("p1");
    expect(form()).toBe("Published");
  });

  it("follows the changes made on the screens it opens", async () => {
    await renderScreen();
    act(() => session.set(editing("Changed")));
    expect(form()).toBe("Changed");
  });

  it("keeps what was saved drawn while the screen slides away", async () => {
    await renderScreen();
    act(() => session.set(null));
    expect(form()).toBe("Published");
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

  it("ends the session without a notice when it is removed", async () => {
    await renderScreen();
    act(() => seen.removed());
    expect(session.leave).toHaveBeenCalledOnce();
    expect(seen.notice).not.toHaveBeenCalled();
  });
});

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

import { ComposeDetailsScreen } from "./ComposeDetailsScreen";
import type { ComposeState } from "./compose-session";

const seen = vi.hoisted(() => ({
  router: { push: vi.fn(), dismiss: vi.fn(), replace: vi.fn() },
  /** The names of the routes in the stack, the details last. */
  stack: [] as string[],
  prevented: false,
  onPrevented: null as unknown,
  alert: vi.fn(),
  notice: vi.fn(),
  confirmDelete: vi.fn(),
  terms: {
    status: "accepted",
    agreed: false,
    setAgreed: vi.fn(),
    satisfied: true,
    ensureAccepted: vi.fn(),
    onRefused: vi.fn(),
  },
}));

vi.mock("react-native", () => ({
  Alert: { alert: seen.alert },
  Platform: { OS: "ios" },
  ScrollView: ({ children }: { children: ReactNode }) => children,
  StyleSheet: { create: (styles: unknown) => styles },
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  View: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => seen.router,
  useNavigation: () => ({
    getState: () => ({
      index: seen.stack.length - 1,
      routes: seen.stack.map((name) => ({ name })),
    }),
  }),
  usePreventRemove: (prevented: boolean, callback: unknown) => {
    seen.prevented = prevented;
    seen.onPrevented = callback;
    return () => undefined;
  },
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
  Button: (p: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
    testID: string;
  }) => (
    <button data-testid={p.testID} disabled={p.disabled} onClick={p.onPress}>
      {p.title}
    </button>
  ),
  FormError: (p: { message: string; testID: string }) => (
    <p data-testid={p.testID}>{p.message}</p>
  ),
  ListRow: (p: {
    subtitle?: string;
    onPress: () => void;
    disabled?: boolean;
    testID: string;
  }) => (
    <button data-testid={p.testID} disabled={p.disabled} onClick={p.onPress}>
      {p.subtitle}
    </button>
  ),
  ListSection: ({ children }: { children: ReactNode }) => children,
  SectionTitle: () => null,
  SkeletonBlock: () => null,
  SkeletonText: () => null,
  TextField: (p: { value: string; editable: boolean; testID: string }) => (
    <input data-testid={p.testID} value={p.value} readOnly={!p.editable} />
  ),
}));
vi.mock("../../theme", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../theme")>()),
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../../layout", () => ({ useContentWidth: () => 390 }));
vi.mock("../../lib/confirm-delete", () => ({
  confirmDelete: seen.confirmDelete,
}));
vi.mock("../../navigation/screen-notice", () => ({
  postScreenNotice: seen.notice,
}));
vi.mock("../account/TermsAgreementField", () => ({
  TermsAgreementField: () => null,
}));
vi.mock("../puzzle/components/SolutionReplay", () => ({
  SolutionReplay: () => null,
}));
vi.mock("../shared-games/use-terms-gate", () => ({
  useTermsGate: () => seen.terms,
}));
vi.mock("./ComposeSignUpOffer", () => ({ ComposeSignUpOffer: () => null }));
vi.mock("./ComposeStatusLine", () => ({ ComposeStatusLine: () => null }));
vi.mock("./use-position-tags", () => ({
  usePositionTags: () => ({ themes: [] }),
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
    publish: vi.fn(),
    discard: vi.fn(),
    update: vi.fn(),
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    composeSessions: { puzzle: session, memory: session },
    useComposeConflictAlert: () => undefined,
    useRequireComposeSession: () =>
      useSyncExternalStore(subscribe, () => state),
  };
});

const session = (
  (await import("./use-compose-session")) as unknown as {
    composeSessions: Record<
      PositionDraftKind,
      {
        set: (state: ComposeState | null) => void;
        publish: ReturnType<typeof vi.fn>;
        discard: ReturnType<typeof vi.fn>;
      }
    >;
  }
).composeSessions.memory;

const DETAIL = "practice/position-memory/[id]";
const POSITION = "practice/position-memory/compose/position";
const DETAILS = "practice/position-memory/compose/details";
const EDIT = "practice/position-memory/compose/edit";

function open(
  target: ComposeState["target"],
  kind: PositionDraftKind = "memory",
  payload: Partial<ComposeState["payload"]> = {},
) {
  session.set({
    kind,
    payload: {
      ...emptyPositionDraftPayload(),
      fen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1",
      title: " Rook endgame ",
      ...payload,
    },
    link: null,
    sync: "idle",
    errorCode: null,
    conflict: null,
    references: null,
    flipped: false,
    target,
  });
  render(<ComposeDetailsScreen kind={kind} />);
}
const CHANGED = { positionId: "p1", changed: true };
const UNCHANGED = { positionId: "p1", changed: false };

const button = () => screen.getByTestId<HTMLButtonElement>("compose-publish");
const press = () =>
  act(async () => {
    fireEvent.click(button());
  });

describe("ComposeDetailsScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seen.stack = ["(tabs)", DETAIL, POSITION, DETAILS];
    seen.terms.satisfied = true;
    seen.terms.ensureAccepted.mockResolvedValue(null);
    // The session is over by the time it answers, as the real one is.
    session.publish.mockImplementation(async () => {
      session.set(null);
      return { positionId: "p1" };
    });
    session.discard.mockImplementation(async () => {
      session.set(null);
      return null;
    });
  });
  afterEach(() => {
    cleanup();
    session.set(null);
  });

  describe("on a published problem", () => {
    beforeEach(() => {
      seen.stack = ["(tabs)", DETAIL, EDIT];
    });

    it("opens the position and the solution, each by itself", () => {
      open(UNCHANGED, "puzzle");
      fireEvent.click(screen.getByTestId("compose-edit-position"));
      expect(seen.router.push).toHaveBeenLastCalledWith({
        pathname: "/practice/puzzle/compose/position",
        params: { edit: "p1" },
      });
      fireEvent.click(screen.getByTestId("compose-edit-solution"));
      expect(seen.router.push).toHaveBeenLastCalledWith(
        "/practice/puzzle/compose/solution",
      );
    });

    it("has no solution to edit for a position to remember", () => {
      open(UNCHANGED);
      expect(screen.queryByTestId("compose-edit-position")).not.toBeNull();
      expect(screen.queryByTestId("compose-edit-solution")).toBeNull();
    });

    it("says on its row what keeps the edit from being saved", () => {
      open(CHANGED, "puzzle", { solution: [] });
      expect(screen.getByTestId("compose-edit-solution").textContent).toBe(
        "positionCompose.errors.solutionRequired",
      );
      expect(screen.getByTestId("compose-edit-position").textContent).toBe("");
    });

    it("lets the author leave without a question when nothing changed", () => {
      open(UNCHANGED);
      expect(seen.prevented).toBe(false);
    });

    it("asks before changes are lost, and leaves once they are discarded", () => {
      open(CHANGED);
      expect(seen.prevented).toBe(true);
      const repeat = vi.fn();
      const leave = seen.onPrevented as (e: { repeat: () => void }) => void;
      act(() => leave({ repeat }));
      expect(repeat).not.toHaveBeenCalled();
      expect(seen.alert).toHaveBeenCalledExactlyOnceWith(
        "positionCompose.edit.discardConfirm.title",
        "positionCompose.edit.discardConfirm.message",
        expect.any(Array),
      );
      const buttons = seen.alert.mock.calls[0][2] as {
        onPress?: () => void;
      }[];
      act(() => buttons[1].onPress?.());
      expect(repeat).toHaveBeenCalledOnce();
      expect(seen.prevented).toBe(false);
    });

    it("saves changes instead of publishing, and offers no deletion", () => {
      open(CHANGED);
      expect(button().textContent).toBe("positionCompose.details.saveChanges");
      expect(button().disabled).toBe(false);
      expect(
        screen.queryByText("positionCompose.details.editNote"),
      ).not.toBeNull();
      expect(
        screen.queryByText("memoryCompose.details.publishNote"),
      ).toBeNull();
      expect(screen.queryByTestId("compose-delete")).toBeNull();
    });

    it("cannot be saved while nothing has changed", () => {
      open(UNCHANGED);
      expect(button().disabled).toBe(true);
    });

    it("cannot be saved before the current terms are agreed to", () => {
      seen.terms.satisfied = false;
      open(CHANGED);
      expect(button().disabled).toBe(true);
    });

    it("goes back to the problem's page after saving, and says so there", async () => {
      open(CHANGED);
      await press();
      expect(seen.notice).toHaveBeenCalledExactlyOnceWith({
        kind: "positionUpdated",
        as: "memory",
      });
      expect(seen.router.dismiss).toHaveBeenCalledExactlyOnceWith(1);
      expect(seen.router.replace).not.toHaveBeenCalled();
      expect(seen.prevented).toBe(false);
      // What was saved stays drawn while the screen slides away.
      expect(screen.getByTestId<HTMLInputElement>("compose-title").value).toBe(
        " Rook endgame ",
      );
    });

    it("puts the problem's page in its place when nothing is under it", async () => {
      seen.stack = [EDIT];
      open(CHANGED);
      await press();
      expect(seen.router.dismiss).not.toHaveBeenCalled();
      expect(seen.router.replace).toHaveBeenCalledExactlyOnceWith({
        pathname: "/practice/position-memory/[id]",
        params: { id: "p1", title: "Rook endgame" },
      });
    });

    it("takes no input and cannot be left while it is being saved", async () => {
      session.publish.mockReturnValue(new Promise(() => undefined));
      open(CHANGED);
      await press();
      expect(seen.prevented).toBe(true);
      // Asking to discard what is being saved would make no sense.
      const repeat = vi.fn();
      (seen.onPrevented as (e: { repeat: () => void }) => void)({ repeat });
      expect(repeat).not.toHaveBeenCalled();
      expect(seen.alert).not.toHaveBeenCalled();
      for (const id of ["compose-title", "compose-description"]) {
        expect(screen.getByTestId<HTMLInputElement>(id).readOnly).toBe(true);
      }
      for (const id of ["compose-themes", "compose-chunks"]) {
        expect(screen.getByTestId<HTMLButtonElement>(id).disabled).toBe(true);
      }
    });

    it("stays with the changes and says why when saving fails", async () => {
      session.publish.mockResolvedValue({ error: "offline" });
      open(CHANGED);
      await press();
      expect(screen.getByTestId("compose-error").textContent).toBe(
        "positionCompose.errors.offline",
      );
      expect(seen.terms.onRefused).toHaveBeenCalledWith("offline");
      expect(seen.notice).not.toHaveBeenCalled();
      expect(seen.router.dismiss).not.toHaveBeenCalled();
      expect(button().disabled).toBe(false);
    });

    it("says that the problem is gone when it was deleted meanwhile", async () => {
      session.publish.mockResolvedValue({ error: "notFound" });
      open(CHANGED);
      await press();
      expect(screen.getByTestId("compose-error").textContent).toBe(
        "positionCompose.errors.problemNotFound",
      );
    });
  });

  describe("on a new problem or a draft", () => {
    it("says that the draft is gone when it was deleted meanwhile", async () => {
      session.publish.mockResolvedValue({ error: "notFound" });
      open(null);
      await press();
      expect(screen.getByTestId("compose-error").textContent).toBe(
        "positionCompose.errors.notFound",
      );
    });

    it("publishes, and puts the problem's page in place of the steps", async () => {
      open(null);
      expect(button().textContent).toBe("positionCompose.details.publish");
      expect(
        screen.queryByText("memoryCompose.details.publishNote"),
      ).not.toBeNull();
      await press();
      expect(seen.notice).toHaveBeenCalledExactlyOnceWith({
        kind: "positionPublished",
        as: "memory",
      });
      expect(seen.router.dismiss).toHaveBeenCalledExactlyOnceWith(1);
      expect(seen.router.replace).toHaveBeenCalledExactlyOnceWith({
        pathname: "/practice/position-memory/[id]",
        params: { id: "p1", title: "Rook endgame" },
      });
    });

    it("deletes the draft once confirmed, and closes onto the screen under the steps", async () => {
      open(null);
      fireEvent.click(screen.getByTestId("compose-delete"));
      expect(session.discard).not.toHaveBeenCalled();
      const confirmed = seen.confirmDelete.mock.calls[0][2] as () => void;
      await act(async () => confirmed());
      expect(session.discard).toHaveBeenCalledOnce();
      expect(seen.notice).toHaveBeenCalledExactlyOnceWith({
        kind: "positionDraftDeleted",
      });
      expect(seen.router.dismiss).toHaveBeenCalledExactlyOnceWith(2);
      expect(seen.router.replace).not.toHaveBeenCalled();
    });
  });
});
